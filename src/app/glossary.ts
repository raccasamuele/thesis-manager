/**
 * Dati tecnici (F5): glossario in `project/glossary/<id>`, formule in `project/formulas/<id>`.
 * Controlli di unità e dimensioni fatti dal codice; Claude propone solo voci del glossario.
 */
import { app } from "./state";
import { logAi } from "./aiLog";
import { sampleError } from "./sources";
import { loadText } from "./review";
import { cap } from "../runtime/caps";
import { SCHEMA_VERSION, nowIso } from "../data/schema";
import type { Doc } from "../data/store";
import { glossaryPrompt, parseGlossary, unitIssues, type GlossaryEntry, type Formula, type ProposedEntry, type UnitIssue } from "../core/glossary";

export const gl = {
  entries: [] as Array<Doc<GlossaryEntry>>,
  formulas: [] as Array<Doc<Formula>>,
  /** Testo dei capitoli (solo paragrafi), letto dal db alla prima apertura. */
  texts: new Map<string, string>(),
  unitIssues: null as UnitIssue[] | null,
};

let started = false;
const gcol = () => `${app.p.project}/glossary`;
const fcol = () => `${app.p.project}/formulas`;

export function initGlossary(): void {
  if (started) return;
  started = true;
  const noop = () => undefined;
  app.store.watch(gcol(), (list) => { gl.entries = list.map((d) => ({ id: d.id, data: d.data as unknown as GlossaryEntry })).sort((a, b) => a.data.symbol.localeCompare(b.data.symbol, "it")); app.emit(); }, noop);
  app.store.watch(fcol(), (list) => { gl.formulas = list.map((d) => ({ id: d.id, data: d.data as unknown as Formula })).sort((a, b) => a.data.createdAt.localeCompare(b.data.createdAt)); app.emit(); }, noop);
}

export const newEntry = (p: Partial<GlossaryEntry> = {}): GlossaryEntry => ({ schemaVersion: SCHEMA_VERSION, symbol: "", meaning: "", unit: "", kind: "simbolo", chapterIds: [], origin: "manuale", createdAt: nowIso(), updatedAt: nowIso(), ...p });
export const newFormula = (p: Partial<Formula> = {}): Formula => ({ schemaVersion: SCHEMA_VERSION, name: "", expr: "", chapterId: null, createdAt: nowIso(), updatedAt: nowIso(), ...p });

async function put<T>(list: Array<Doc<T>>, col: string, id: string | null, data: T): Promise<string> {
  const did = id ?? app.store.newId(col);
  const i = list.findIndex((x) => x.id === did);
  if (i >= 0) list[i] = { id: did, data }; else list.push({ id: did, data });
  app.emit();
  await app.store.set(`${col}/${did}`, data);
  return did;
}

export const saveEntry = (id: string | null, e: GlossaryEntry) => put(gl.entries, gcol(), id, { ...e, updatedAt: nowIso() });
export const saveFormula = (id: string | null, f: Formula) => put(gl.formulas, fcol(), id, { ...f, updatedAt: nowIso() });
export async function deleteEntry(id: string) { gl.entries = gl.entries.filter((x) => x.id !== id); app.emit(); await app.store.delete(`${gcol()}/${id}`); }
export async function deleteFormula(id: string) { gl.formulas = gl.formulas.filter((x) => x.id !== id); app.emit(); await app.store.delete(`${fcol()}/${id}`); }

const live = () => app.data.chapters.filter((c) => !c.data.missing);

/** Legge (una volta) il testo dei capitoli e ricalcola i problemi delle unità. */
export async function loadTexts(fresh = false): Promise<void> {
  for (const c of live()) {
    if (!fresh && gl.texts.has(c.id)) continue;
    const t = await loadText(c.id, fresh);
    gl.texts.set(c.id, t ? t.blocks.filter((b) => b.k !== "h").map((b) => b.t).join("\n") : "");
  }
  gl.unitIssues = unitIssues(live().map((c) => ({ id: c.id, text: gl.texts.get(c.id) ?? "" })));
  app.emit();
}

export async function proposeGlossary(signal?: AbortSignal): Promise<ProposedEntry[]> {
  const sample = await cap("sample");
  if (!sample) throw new Error("Claude non è disponibile in questa vista.");
  await loadTexts();
  const chs = live().map((c, i) => ({ id: c.id, n: i + 1, title: c.data.title, text: gl.texts.get(c.id) ?? "" })).filter((c) => c.text);
  if (!chs.length) throw new Error("Il testo dei capitoli non è ancora stato letto: sincronizza la tesi.");
  let budget = 80_000;
  const clipped = chs.map((c) => { const t = c.text.slice(0, Math.max(1500, Math.min(c.text.length, budget))); budget -= t.length; return { ...c, text: t }; });
  const known = gl.entries.map((e) => e.data.symbol);
  const prompt = glossaryPrompt(clipped, known);
  let raw: unknown;
  try { raw = await sample.json(prompt, { modelTier: "default", signal }); } catch (e) { throw new Error(sampleError(e)); }
  const res = parseGlossary(raw, chs, new Set(known));
  void logAi({ kind: "glossario", what: `Proposta di glossario: ${res.length} voci`, tier: "default", inChars: prompt.length, outChars: JSON.stringify(raw ?? "").length });
  return res;
}

export async function addProposed(list: ProposedEntry[]): Promise<number> {
  for (const p of list) await saveEntry(null, newEntry({ symbol: p.symbol, meaning: p.meaning, unit: p.unit, kind: p.kind, chapterIds: p.chapterId ? [p.chapterId] : [], origin: "claude" }));
  return list.length;
}
