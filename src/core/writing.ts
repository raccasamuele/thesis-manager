/**
 * Scrittura assistita e mappa affermazioni ↔ fonti (F3). Moduli puri: istruzioni per Claude,
 * lettura delle risposte, segnaposto, differenze parola per parola, verifica delle affermazioni
 * nel testo. Nessun testo proposto finisce nella tesi: lo studente lo copia, se vuole.
 */
import { normalizeParagraph } from "./text";
import { quoteIn, type Para } from "./review";

export type WritingMode = "scaletta" | "migliora" | "bozza";
export const MODE_LABEL: Record<WritingMode, string> = { scaletta: "Scaletta", migliora: "Migliora il mio testo", bozza: "Bozza" };

export const PLACEHOLDERS = ["[DATO MANCANTE]", "[FONTE?]"] as const;
const PH_RE = /\[(DATO MANCANTE|FONTE\?)[^\]]*\]/g;

/** Segnaposto presenti in un testo, con quante volte compaiono. */
export function placeholders(text: string): { data: number; source: number } {
  let data = 0, source = 0;
  for (const m of text.matchAll(PH_RE)) { if (m[1] === "DATO MANCANTE") data++; else source++; }
  return { data, source };
}

/** Divide un testo in pezzi normali e segnaposto, per evidenziarli. */
export function splitPlaceholders(text: string): Array<{ t: string; ph: boolean }> {
  const out: Array<{ t: string; ph: boolean }> = [];
  let i = 0;
  for (const m of text.matchAll(PH_RE)) {
    if (m.index! > i) out.push({ t: text.slice(i, m.index), ph: false });
    out.push({ t: m[0], ph: true });
    i = m.index! + m[0].length;
  }
  if (i < text.length) out.push({ t: text.slice(i), ph: false });
  return out;
}

export type DiffOp = { op: "=" | "+" | "-"; t: string };

/** Differenza parola per parola (LCS): parole, spazi e punteggiatura sono pezzi separati. */
export function wordDiff(a: string, b: string, maxTokens = 2500): DiffOp[] {
  const tok = (s: string) => s.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];
  const A = tok(a), B = tok(b);
  if (A.length * B.length > maxTokens * maxTokens) return [{ op: "-", t: a }, { op: "+", t: b }];
  const n = A.length, m = B.length;
  const L: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffOp[] = [];
  const push = (op: DiffOp["op"], t: string) => { const last = out[out.length - 1]; if (last && last.op === op) last.t += t; else out.push({ op, t }); };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { push("=", A[i]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) push("-", A[i++]);
    else push("+", B[j++]);
  }
  while (i < n) push("-", A[i++]);
  while (j < m) push("+", B[j++]);
  return out;
}

export interface WritingContext {
  thesisTitle: string;
  chapterTitle: string | null;
  objectives: string[];
  outline: string;
  /** Fonti collegate, con un riassunto dalla scheda: si citano solo queste. */
  sources: Array<{ cite: string; summary: string | null }>;
}

const RULES = [
  "Scrivi in italiano accademico, chiaro e preciso.",
  "Non inventare mai dati, numeri, risultati o riferimenti bibliografici.",
  "Dove serve un dato che non hai scrivi [DATO MANCANTE: cosa serve]. Dove serve una fonte che non è nell'elenco scrivi [FONTE?].",
  "Puoi citare solo le fonti dell'elenco, nella forma [Autore anno], e solo per ciò che il loro riassunto dice davvero.",
];

function contextBlock(c: WritingContext): string {
  return [
    `Tesi: ${c.thesisTitle || "(titolo non indicato)"}`,
    c.chapterTitle ? `Capitolo: ${c.chapterTitle}` : "",
    c.objectives.length ? `Obiettivi del capitolo:\n${c.objectives.map((o) => `- ${o}`).join("\n")}` : "",
    c.outline ? `Struttura attuale:\n${c.outline}` : "",
    c.sources.length ? `Fonti disponibili:\n${c.sources.map((s) => `- ${s.cite}${s.summary ? `: ${s.summary.slice(0, 300)}` : ""}`).join("\n")}` : "Fonti disponibili: nessuna.",
  ].filter(Boolean).join("\n");
}

export function writingPrompt(mode: WritingMode, input: string, c: WritingContext): string {
  const task: Record<WritingMode, string> = {
    scaletta: "Proponi una scaletta per il capitolo: titoli di sezione e sottosezione, e per ognuna 1–3 punti su cosa scrivere e quali fonti usare. Tieni conto della struttura attuale e degli obiettivi.",
    migliora: "Migliora il testo dello studente qui sotto: correttezza, chiarezza, registro accademico, coesione. Mantieni il significato, i dati e le citazioni esattamente come sono; non aggiungere contenuti nuovi. Se un'affermazione richiede una fonte che manca, aggiungi [FONTE?].",
    bozza: "Scrivi una prima bozza della parte richiesta, da usare come traccia che lo studente riscriverà. Usa i segnaposto ovunque manchi un dato o una fonte.",
  };
  return [
    task[mode], "", "Regole:", ...RULES.map((r) => `- ${r}`), "", contextBlock(c), "",
    mode === "migliora" ? `Testo dello studente:\n${input}` : `Richiesta dello studente:\n${input || "(nessuna indicazione aggiuntiva)"}`,
    "",
    'Rispondi solo con JSON: {"text":"il testo proposto (Markdown semplice)","notes":["breve spiegazione di una scelta o di cosa verificare"]}',
  ].join("\n");
}

export interface WritingResult { text: string; notes: string[] }

export function parseWriting(raw: unknown): WritingResult {
  const o = (raw ?? {}) as { text?: unknown; notes?: unknown };
  const text = typeof o.text === "string" ? o.text.trim().slice(0, 30_000) : typeof raw === "string" ? raw.trim() : "";
  const notes = Array.isArray(o.notes) ? o.notes.filter((n): n is string => typeof n === "string" && !!n.trim()).map((n) => n.trim().slice(0, 400)).slice(0, 8) : [];
  return { text, notes };
}

/* ---------------- mappa affermazioni ↔ fonti ---------------- */

export type ClaimSupport = "fonte" | "verificare" | "manca";
export const SUPPORT_LABEL: Record<ClaimSupport, string> = { fonte: "Sostenuta da una fonte", verificare: "Fonte da verificare", manca: "Fonte mancante" };

export interface Claim {
  paraIndex: number;
  /** L'affermazione come appare nel testo (verificata dal codice). */
  text: string;
  verified: boolean;
  section: string;
  support: ClaimSupport;
  /** Fonte proposta (id della biblioteca), con il passaggio e la pagina indicati da Claude. */
  sourceId: string | null;
  evidence: string | null;
  page: number | null;
  /** Esito della verifica del passaggio nel testo della fonte (null se la fonte non ha testo). */
  evidenceCheck: "ok" | "moved" | "no" | null;
  note: string;
}

export interface ClaimsDoc { schemaVersion: number; at: string; textHash: string; claims: Claim[] }

export function claimsPrompt(c: WritingContext & { paras: Para[]; sourceIds: string[] }): string {
  const src = c.sources.map((s, i) => `S${i + 1} (id ${c.sourceIds[i]}): ${s.cite}${s.summary ? ` — ${s.summary.slice(0, 400)}` : ""}`).join("\n");
  return [
    "Individua nel capitolo qui sotto le affermazioni che richiedono una fonte (dati, numeri, risultati di altri, definizioni normative, affermazioni non ovvie). Al massimo 25, le più importanti.",
    "Per ognuna:",
    "- copia in \"claim\" la frase o la parte di frase esatta dal paragrafo [P…] (carattere per carattere);",
    "- \"support\": \"fonte\" se una fonte dell'elenco la sostiene, \"verificare\" se una fonte potrebbe sostenerla ma va controllato, \"manca\" se nessuna fonte dell'elenco la sostiene;",
    "- \"source\": l'identificativo S… della fonte (o null) e, se la conosci dal riassunto, \"evidence\" con le parole della fonte e \"page\" con la pagina (o null);",
    "- \"note\": cosa cercare o controllare, in una frase.",
    "Con gli strumenti cerca_nelle_fonti e leggi_pagine (usano l'id) puoi cercare nel testo delle fonti il passaggio esatto e la pagina: \"evidence\" va copiato alla lettera dalla pagina letta.",
    "Non inventare fonti, pagine o citazioni.",
    "",
    contextBlock({ ...c, sources: [] }).replace(/\n?Fonti disponibili: nessuna\./, ""),
    src ? `Fonti della biblioteca collegate al capitolo:\n${src}` : "Nessuna fonte collegata al capitolo.",
    "",
    "Paragrafi:",
    c.paras.map((p) => `[P${p.i}] ${p.t}`).join("\n\n"),
    "",
    'Rispondi solo con JSON: {"claims":[{"p":"P3","claim":"…","support":"manca","source":null,"evidence":null,"page":null,"note":"…"}]}',
  ].join("\n");
}

/**
 * Legge la mappa: l'affermazione deve stare nel testo (altrimenti è segnata come non ritrovata),
 * la fonte deve essere dell'elenco; la verifica del passaggio nella fonte la fa `checkEvidence`.
 */
export function parseClaims(raw: unknown, paras: Para[], sourceIds: string[], checkEvidence: (sourceId: string, evidence: string, page: number | null) => Claim["evidenceCheck"]): Claim[] {
  const list = Array.isArray((raw as { claims?: unknown })?.claims) ? (raw as { claims: unknown[] }).claims : [];
  const byId = new Map(paras.map((p) => [`P${p.i}`, p]));
  const out: Claim[] = [];
  const seen = new Set<string>();
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const text = typeof o.claim === "string" ? normalizeParagraph(o.claim).slice(0, 500) : "";
    if (text.length < 8) continue;
    let para = byId.get(String(o.p ?? "").trim().toUpperCase());
    let verified = !!para && quoteIn(text, para.t);
    if (!verified) { const other = paras.find((p) => quoteIn(text, p.t)); if (other) { para = other; verified = true; } }
    if (!para) continue;
    const key = `${para.i}|${text.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const sv = String(o.source ?? "").trim();
    const m = /^S(\d+)$/i.exec(sv);
    const sourceId = m ? sourceIds[Number(m[1]) - 1] ?? null : sourceIds.includes(sv) ? sv : null;
    const evidence = sourceId && typeof o.evidence === "string" && o.evidence.trim() ? o.evidence.trim().slice(0, 600) : null;
    const page = sourceId && Number.isFinite(Number(o.page)) && Number(o.page) > 0 ? Math.floor(Number(o.page)) : null;
    let support = (["fonte", "verificare", "manca"].includes(o.support as string) ? o.support : "verificare") as ClaimSupport;
    if (!sourceId) support = "manca";
    const evidenceCheck = sourceId && evidence ? checkEvidence(sourceId, evidence, page) : null;
    // una fonte «che sostiene» senza un passaggio ritrovato resta da verificare
    if (support === "fonte" && evidenceCheck !== "ok" && evidenceCheck !== "moved") support = "verificare";
    out.push({ paraIndex: para.i, text, verified, section: para.section, support, sourceId, evidence, page, evidenceCheck, note: typeof o.note === "string" ? o.note.trim().slice(0, 300) : "" });
    if (out.length >= 40) break;
  }
  return out.sort((a, b) => a.paraIndex - b.paraIndex);
}

export function claimCounts(claims: Claim[]): Record<ClaimSupport, number> {
  const c: Record<ClaimSupport, number> = { fonte: 0, verificare: 0, manca: 0 };
  claims.forEach((x) => c[x.support]++);
  return c;
}

/** Registro d'uso dell'IA come Markdown leggibile (per l'ateneo o il relatore). */
export function aiLogMarkdown(entries: Array<{ at: string; kind: string; what: string; tier: string; inChars: number; outChars: number }>, labels: Record<string, string>, title: string): string {
  const rows = entries.map((e) => `| ${e.at.slice(0, 16).replace("T", " ")} | ${labels[e.kind] ?? e.kind} | ${e.what.replace(/\|/g, "/").replace(/\s+/g, " ")} | ${e.tier} | ${e.outChars} |`);
  return [`# Registro d'uso dell'IA`, "", title ? `Tesi: ${title}` : "", "", "Ogni testo proposto da Claude nell'app è annotato qui. L'app non scrive nel documento della tesi: le proposte sono state valutate e, se usate, riscritte dallo studente.", "", "| Data (UTC) | Uso | Su cosa | Livello | Caratteri prodotti |", "|---|---|---|---|---|", ...rows, ""].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}
