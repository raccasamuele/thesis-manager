/**
 * Assistente, scrittura assistita e mappa affermazioni ↔ fonti (F3). Tutto passa da `sample`,
 * finisce nel registro d'uso dell'IA e non scrive mai nella tesi: i testi si copiano.
 */
import { app } from "./state";
import { logAi, readAiLog, AI_KIND_LABEL } from "./aiLog";
import { sampleError, libraryTools, thesisContext, loadPages } from "./sources";
import { review, loadText, findingsOf } from "./review";
import { cap } from "../runtime/caps";
import { SCHEMA_VERSION } from "../data/schema";
import { shortCite, verifyQuote } from "../core/sources";
import { paragraphsOf, outlineOf, KIND_LABEL, SEVERITY_LABEL, STATUS_LABEL } from "../core/review";
import {
  writingPrompt, parseWriting, claimsPrompt, parseClaims, aiLogMarkdown,
  type WritingMode, type WritingResult, type WritingContext, type ClaimsDoc,
} from "../core/writing";

const claimsPath = (chapterId: string) => `${app.p.project}/claims/${chapterId}`;

function context(chapterId: string | null): WritingContext {
  const ch = chapterId ? app.data.chapters.find((c) => c.id === chapterId) : null;
  const text = chapterId ? review.texts.get(chapterId) : undefined;
  const linked = app.data.sources.filter((s) => !chapterId || s.data.chapterIds.includes(chapterId)).filter((s) => s.data.status !== "discarded").slice(0, 25);
  return {
    thesisTitle: app.data.project?.title ?? "",
    chapterTitle: ch?.data.title ?? null,
    objectives: ch?.data.objectives.map((o) => o.text).filter(Boolean) ?? [],
    outline: text ? outlineOf(text.blocks) : "",
    sources: linked.map((s) => ({ cite: shortCite(s.data), summary: s.data.card?.summary ?? null })),
  };
}

async function sampleOrThrow() {
  const s = await cap("sample");
  if (!s) throw new Error("Claude non è disponibile in questa vista.");
  return s;
}

export async function write(mode: WritingMode, input: string, chapterId: string | null, signal?: AbortSignal): Promise<WritingResult> {
  const sample = await sampleOrThrow();
  if (chapterId) await loadText(chapterId);
  const prompt = writingPrompt(mode, input.slice(0, 40_000), context(chapterId));
  let raw: unknown;
  try { raw = await sample.json(prompt, { modelTier: "default", signal }); } catch (e) { throw new Error(sampleError(e)); }
  const res = parseWriting(raw);
  if (!res.text) throw new Error("Claude non ha proposto un testo: riprova.");
  const ch = chapterId ? app.data.chapters.find((c) => c.id === chapterId)?.data.title : null;
  void logAi({ kind: "scrittura", what: `${mode === "scaletta" ? "Scaletta" : mode === "migliora" ? "Testo migliorato" : "Bozza"}${ch ? ` · ${ch}` : ""}${input ? ` · ${input.slice(0, 80)}` : ""}`, tier: "default", inChars: prompt.length, outChars: res.text.length });
  return res;
}

/* ---------------- assistente con strumenti ---------------- */

export interface Turn { role: "user" | "assistant"; content: string }

const ASSISTANT_RULES = `Sei l'assistente di Thesis Manager, il centro di controllo della tesi di laurea dello studente. Rispondi in italiano, breve e concreto.
Usa gli strumenti per leggere i capitoli, le segnalazioni della revisione, le attività e le fonti: non indovinare.
Non inventare dati, numeri o riferimenti. Quando usi una fonte cita [Autore anno, p. N]. Non puoi modificare la tesi né i dati dell'app: proponi, e lo studente decide.`;

export async function askAssistant(turns: Turn[], screen: string, opts: { onText?: (t: string) => void; onTool?: (m: string) => void; signal?: AbortSignal } = {}): Promise<string> {
  const sample = await sampleOrThrow();
  const consulted = new Map<string, { id: string; cite: string; page: number }>();
  const { tools: lib } = libraryTools(consulted, opts.onTool);
  const live = app.data.chapters.filter((c) => !c.data.missing);
  const tools = [
    ...lib,
    {
      name: "elenco_capitoli",
      description: "Capitoli della tesi: id, numero, titolo, stato, parole, obiettivo di parole, segnalazioni aperte.",
      inputSchema: { type: "object" as const, properties: {} },
      execute: async () => live.map((c, i) => ({ id: c.id, numero: i + 1, titolo: c.data.title, stato: c.data.status, parole: c.data.words, obiettivo: c.data.targetWords, segnalazioni_aperte: findingsOf(c.id).filter((f) => f.data.status === "open").length })),
    },
    {
      name: "leggi_capitolo",
      description: "Testo di un capitolo (intestazioni e paragrafi), al massimo 30.000 caratteri.",
      inputSchema: { type: "object" as const, properties: { id: { type: "string" } }, required: ["id"] },
      execute: async (input: unknown) => {
        const id = String((input as { id?: string })?.id ?? "");
        const c = live.find((x) => x.id === id);
        if (!c) throw new Error("Capitolo inesistente: usa un id di elenco_capitoli.");
        opts.onTool?.(`Leggo il capitolo «${c.data.title}»…`);
        const t = await loadText(id);
        if (!t) return { testo: null, nota: "Testo non ancora letto: serve una sincronizzazione." };
        return { titolo: c.data.title, testo: t.blocks.map((b) => (b.k === "h" ? `## ${b.t}` : b.t)).join("\n\n").slice(0, 30_000), tagliato: t.truncated };
      },
    },
    {
      name: "segnalazioni",
      description: "Segnalazioni della revisione (facoltativo: id del capitolo), con stato, gravità, tipo, passaggio e problema.",
      inputSchema: { type: "object" as const, properties: { capitolo: { type: "string" } } },
      execute: async (input: unknown) => {
        const id = (input as { capitolo?: string })?.capitolo;
        return review.findings.filter((f) => !id || f.data.chapterId === id).slice(0, 60).map((f) => ({ capitolo: f.data.chapterId, stato: STATUS_LABEL[f.data.status], gravita: SEVERITY_LABEL[f.data.severity], tipo: KIND_LABEL[f.data.kind], passaggio: f.data.quote, problema: f.data.problem }));
      },
    },
    {
      name: "attivita",
      description: "Attività del piano non completate: titolo, priorità (0–3), scadenza, stato, capitolo.",
      inputSchema: { type: "object" as const, properties: {} },
      execute: async () => app.data.tasks.filter((t) => t.data.status !== "done").slice(0, 80).map((t) => ({ titolo: t.data.title, priorita: t.data.priority, scadenza: t.data.due, stato: t.data.status, capitolo: t.data.chapterId })),
    },
  ];
  const p = app.data.project;
  const head = `${ASSISTANT_RULES}\n\n${thesisContext()}${p?.deadline ? `\nConsegna: ${p.deadline}` : ""}\nOggi: ${new Date().toISOString().slice(0, 10)}\nSchermata aperta: ${screen}`;
  const history = turns.slice(-10);
  const input = history.length === 1 ? `${head}\n\nDomanda: ${history[0].content}` : [{ role: "user" as const, content: `${head}\n\nDomanda: ${history[0].content}` }, ...history.slice(1)];
  let text: string;
  try {
    const r = await sample(input, { tools, modelTier: "default", signal: opts.signal, onText: ({ text: t }: { text: string }) => opts.onText?.(t) });
    text = r.text;
  } catch (e) { throw new Error(sampleError(e)); }
  void logAi({ kind: "assistente", what: history[history.length - 1].content, tier: "default", inChars: JSON.stringify(input).length, outChars: text.length });
  return text;
}

/* ---------------- mappa affermazioni ↔ fonti ---------------- */

export async function readClaims(chapterId: string): Promise<ClaimsDoc | null> {
  const d = (await app.store.get(claimsPath(chapterId)).catch(() => undefined)) as unknown as ClaimsDoc | undefined;
  return d?.claims ? d : null;
}

export async function mapClaims(chapterId: string, onTool?: (m: string) => void, signal?: AbortSignal): Promise<ClaimsDoc> {
  const sample = await sampleOrThrow();
  const ch = app.data.chapters.find((c) => c.id === chapterId);
  const text = await loadText(chapterId, true);
  if (!ch || !text) throw new Error("Il testo del capitolo non è ancora stato letto: sincronizza la tesi.");
  const paras = paragraphsOf(text.blocks, ch.data.title);
  if (!paras.length) throw new Error("Il capitolo è vuoto.");
  const ctx = context(chapterId);
  const linked = app.data.sources.filter((s) => s.data.chapterIds.includes(chapterId) && s.data.status !== "discarded").slice(0, 25);
  const others = app.data.sources.filter((s) => !linked.includes(s) && s.data.pageChunks > 0 && s.data.status !== "discarded").slice(0, 25);
  const all = [...linked, ...others];
  const sourceIds = all.map((s) => s.id);
  const consulted = new Map<string, { id: string; cite: string; page: number }>();
  const { tools } = libraryTools(consulted, onTool);
  // limite di dimensione: i paragrafi più lunghi vengono troncati, non tolti
  let budget = 60_000;
  const trimmed = paras.map((p) => { const t = p.t.slice(0, Math.max(200, Math.min(p.t.length, budget))); budget -= t.length; return { ...p, t }; });
  const prompt = claimsPrompt({ ...ctx, sources: all.map((s) => ({ cite: shortCite(s.data), summary: s.data.card?.summary ?? null })), paras: trimmed, sourceIds });
  let raw: unknown;
  try { raw = await sample.json(prompt, { modelTier: "default", tools: tools.length && others.length + linked.length ? tools : undefined, signal }); } catch (e) { throw new Error(sampleError(e)); }
  const pages = new Map<string, string[]>();
  for (const s of all) if (s.data.pageChunks > 0) pages.set(s.id, await loadPages(s.id).catch(() => []));
  const claims = parseClaims(raw, paras, sourceIds, (id, ev, page) => {
    const pg = pages.get(id);
    return pg?.length ? verifyQuote(ev, pg, page).check : null;
  });
  const doc: ClaimsDoc = { schemaVersion: SCHEMA_VERSION, at: new Date().toISOString(), textHash: text.hash, claims };
  await app.store.set(claimsPath(chapterId), doc);
  void logAi({ kind: "fonti-affermazioni", what: `${ch.data.title}: ${claims.length} affermazioni`, tier: "default", inChars: prompt.length, outChars: JSON.stringify(raw ?? "").length });
  return doc;
}

/* ---------------- registro d'uso dell'IA ---------------- */

export async function aiLogText(): Promise<string> {
  const entries = await readAiLog(24);
  return aiLogMarkdown(entries, AI_KIND_LABEL, app.data.project?.title ?? "");
}
