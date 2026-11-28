/**
 * Revisione (F3, PLAN §7): segnalazioni di Claude ancorate a un paragrafo del capitolo.
 * Tutto ciò che si può fare col codice si fa qui: scelta dei paragrafi da rivedere (revisione
 * incrementale con le impronte), lotti, istruzioni, verifica letterale del passaggio citato,
 * deduplicazione, stati e storico, filtri. Claude dà solo il giudizio e le parole.
 */
import type { TextBlock } from "./chapterText";
import { cyrb53, normalizeParagraph } from "./text";

export type ReviewKind = "linguistica" | "strutturale" | "tecnica" | "coerenza" | "citazioni" | "lineeguida";
export type Severity = "alta" | "media" | "bassa";
export type FindingStatus = "open" | "accepted" | "rejected" | "resolved";

export const KINDS: ReviewKind[] = ["linguistica", "strutturale", "tecnica", "coerenza", "citazioni", "lineeguida"];
export const KIND_LABEL: Record<ReviewKind, string> = {
  linguistica: "Linguistica", strutturale: "Struttura", tecnica: "Tecnica", coerenza: "Coerenza", citazioni: "Citazioni", lineeguida: "Linee guida",
};
const KIND_HELP: Record<ReviewKind, string> = {
  linguistica: "grammatica, ortografia, punteggiatura, registro accademico, ripetizioni, frasi troppo lunghe o ambigue",
  strutturale: "ordine degli argomenti, passaggi logici mancanti, transizioni, paragrafi fuori posto rispetto alla scaletta",
  tecnica: "correttezza tecnica e scientifica, unità di misura, grandezze, formule, affermazioni imprecise o troppo generiche",
  coerenza: "contraddizioni interne, terminologia o simboli usati in modo non uniforme, riferimenti ad altre parti che non tornano",
  citazioni: "affermazioni che richiedono una fonte e non la citano, dati senza provenienza, citazioni incomplete",
  lineeguida: "rispetto delle linee guida indicate qui sotto (solo quelle, non altre regole)",
};
export const SEVERITY_LABEL: Record<Severity, string> = { alta: "Grave", media: "Media", bassa: "Lieve" };
export const STATUS_LABEL: Record<FindingStatus, string> = { open: "Da valutare", accepted: "Accettata", rejected: "Rifiutata", resolved: "Risolta" };
const SEV_ORDER: Record<Severity, number> = { alta: 0, media: 1, bassa: 2 };
const STATUS_ORDER: Record<FindingStatus, number> = { open: 0, accepted: 1, resolved: 2, rejected: 3 };

export interface FindingEvent { at: string; status: FindingStatus; note?: string }

export interface Finding {
  schemaVersion: number;
  chapterId: string;
  kind: ReviewKind;
  severity: Severity;
  /** Passaggio segnalato, copiato dal testo (dato estratto). */
  quote: string;
  /** Il codice ha ritrovato il passaggio alla lettera nel paragrafo. */
  verified: boolean;
  /** Ancora: impronta e posizione del paragrafo alla lettura, titolo della sezione. */
  paraHash: string;
  paraIndex: number;
  section: string;
  /** Interpretazione di Claude. */
  title: string;
  problem: string;
  why: string;
  /** Suggerimento di Claude: lo applica lo studente, l'app non scrive nella tesi. */
  proposal: string | null;
  sourceIds: string[];
  status: FindingStatus;
  history: FindingEvent[];
  /** Chiave per non riproporre la stessa segnalazione (anche se rifiutata). */
  key: string;
  runAt: string;
  updatedAt: string;
}

/** Memoria della revisione di un capitolo: impronte dei paragrafi già rivisti, per tipo. */
export interface ReviewMemo {
  schemaVersion: number;
  byKind: Partial<Record<ReviewKind, string[]>>;
  lastRunAt: string | null;
}

export interface Para { i: number; h: string; t: string; section: string }

const norm = (s: string) =>
  normalizeParagraph(String(s).replace(/[‘’`´]/g, "'").replace(/[“”«»„]/g, '"').replace(/[–—]/g, "-")).toLowerCase();

export const paraHash = (t: string) => cyrb53(normalizeParagraph(t));

/** Paragrafi del capitolo (le intestazioni danno il nome della sezione). */
export function paragraphsOf(blocks: TextBlock[], chapterTitle = ""): Para[] {
  const out: Para[] = [];
  let section = chapterTitle;
  blocks.forEach((b, i) => {
    if (b.k === "h") { section = b.t; return; }
    const t = normalizeParagraph(b.t);
    if (t.length < 2) return;
    out.push({ i, h: paraHash(t), t, section });
  });
  return out;
}

/** Struttura del capitolo come contesto: le intestazioni con il loro livello. */
export function outlineOf(blocks: TextBlock[]): string {
  return blocks.filter((b) => b.k === "h").map((b) => `${"  ".repeat(Math.max(0, (b.l ?? 2) - 2))}- ${b.t}`).join("\n");
}

/**
 * Paragrafi da rivedere: con `full` tutti, altrimenti solo quelli che per almeno uno dei tipi
 * scelti non sono ancora stati rivisti (nuovi o modificati dall'ultima revisione).
 */
export function selectForReview(paras: Para[], memo: ReviewMemo | null, kinds: ReviewKind[], full: boolean): Para[] {
  if (full || !memo) return paras.slice();
  const seen = new Map<ReviewKind, Set<string>>(kinds.map((k) => [k, new Set(memo.byKind[k] ?? [])]));
  return paras.filter((p) => kinds.some((k) => !seen.get(k)!.has(p.h)));
}

/** Lotti di paragrafi sotto `maxChars` caratteri; un paragrafo troppo lungo sta da solo. */
export function batches(paras: Para[], maxChars: number): Para[][] {
  const out: Para[][] = [];
  let cur: Para[] = [];
  let n = 0;
  for (const p of paras) {
    if (cur.length && n + p.t.length > maxChars) { out.push(cur); cur = []; n = 0; }
    cur.push(p);
    n += p.t.length + 8;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Aggiorna la memoria: segna rivisti i paragrafi del lotto e dimentica quelli spariti. */
export function updateMemo(memo: ReviewMemo | null, reviewed: Para[], kinds: ReviewKind[], current: Para[], at: string, schemaVersion: number): ReviewMemo {
  const live = new Set(current.map((p) => p.h));
  const byKind: Partial<Record<ReviewKind, string[]>> = {};
  for (const k of KINDS) {
    const s = new Set((memo?.byKind[k] ?? []).filter((h) => live.has(h)));
    if (kinds.includes(k)) reviewed.forEach((p) => s.add(p.h));
    if (s.size) byKind[k] = [...s];
  }
  return { schemaVersion, byKind, lastRunAt: at };
}

export interface PromptInput {
  thesisTitle: string;
  chapterTitle: string;
  outline: string;
  objectives: string[];
  guidelines: string;
  kinds: ReviewKind[];
  paras: Para[];
  /** Fonti collegate al capitolo, per suggerirle nelle segnalazioni sulle citazioni. */
  sources: Array<{ id: string; cite: string }>;
  maxFindings: number;
}

/** I tipi davvero eseguibili: le linee guida servono solo se sono state scritte. */
export function effectiveKinds(kinds: ReviewKind[], guidelines: string): ReviewKind[] {
  return kinds.filter((k) => k !== "lineeguida" || guidelines.trim().length > 0);
}

export function reviewPrompt(x: PromptInput): string {
  const kinds = x.kinds.map((k) => `- "${k}": ${KIND_HELP[k]}`).join("\n");
  const src = x.sources.map((s, i) => `S${i + 1}: ${s.cite}`).join("\n");
  const paras = x.paras.map((p) => `[P${p.i}] (sezione: ${p.section})\n${p.t}`).join("\n\n");
  return [
    "Sei il revisore di una tesi di laurea in italiano. Rivedi SOLO i paragrafi marcati [P…] qui sotto e segnala i problemi reali, come farebbe un relatore attento.",
    "Regole:",
    "- Per ogni problema copia in \"quote\" il passaggio esatto, carattere per carattere, dal paragrafo (al massimo 300 caratteri, il più breve che identifica il problema). Non parafrasare.",
    "- Non riscrivere interi paragrafi. \"proposal\" è una correzione breve e concreta del solo passaggio, oppure null se serve un intervento dello studente (per esempio cercare un dato).",
    "- Non inventare dati, numeri, fonti o riferimenti bibliografici. Se manca una fonte, dillo; se vuoi suggerirne una usa solo gli identificativi S… dell'elenco.",
    "- Gravità: \"alta\" = errore che il relatore segnalerebbe di sicuro o errore tecnico; \"media\" = da correggere; \"bassa\" = miglioramento.",
    `- Al massimo ${x.maxFindings} segnalazioni, le più importanti. Se un paragrafo va bene non segnalare nulla.`,
    "Tipi di revisione richiesti:",
    kinds,
    "",
    `Tesi: ${x.thesisTitle || "(titolo non indicato)"}`,
    `Capitolo: ${x.chapterTitle}`,
    x.objectives.length ? `Obiettivi del capitolo:\n${x.objectives.map((o) => `- ${o}`).join("\n")}` : "",
    x.outline ? `Struttura del capitolo:\n${x.outline}` : "",
    x.kinds.includes("lineeguida") ? `Linee guida:\n${x.guidelines.trim()}` : "",
    src ? `Fonti collegate al capitolo:\n${src}` : "",
    "",
    "Paragrafi da rivedere:",
    paras,
    "",
    'Rispondi solo con JSON: {"findings":[{"p":"P12","kind":"linguistica","severity":"media","quote":"…","title":"titolo breve","problem":"cosa non va","why":"perché è un problema","proposal":"… oppure null","sources":["S1"]}]}',
  ].filter((s) => s !== "").join("\n");
}

export interface ParsedFinding {
  para: Para;
  kind: ReviewKind;
  severity: Severity;
  quote: string;
  verified: boolean;
  title: string;
  problem: string;
  why: string;
  proposal: string | null;
  sourceIds: string[];
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Il passaggio compare alla lettera nel paragrafo (a meno di spazi, apostrofi e maiuscole)? */
export function quoteIn(quote: string, text: string): boolean {
  const q = norm(quote).replace(/^["'.…\s]+|["'.…\s]+$/g, "");
  return q.length >= 3 && norm(text).includes(q);
}

/**
 * Legge la risposta di Claude: scarta ciò che non è nei paragrafi del lotto o ha un tipo non
 * richiesto, verifica il passaggio (se non è nel paragrafo indicato lo cerca negli altri del lotto)
 * e traduce gli identificativi delle fonti.
 */
export function parseFindings(raw: unknown, batch: Para[], kinds: ReviewKind[], sources: Array<{ id: string }>, max = 40): ParsedFinding[] {
  const list = Array.isArray((raw as { findings?: unknown })?.findings) ? ((raw as { findings: unknown[] }).findings) : Array.isArray(raw) ? (raw as unknown[]) : [];
  const byId = new Map(batch.map((p) => [`P${p.i}`, p]));
  const out: ParsedFinding[] = [];
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const kind = str(o.kind, 20) as ReviewKind;
    if (!kinds.includes(kind)) continue;
    const quote = str(o.quote, 400);
    const problem = str(o.problem, 1200);
    if (!quote || !problem) continue;
    let para = byId.get(str(o.p, 12).replace(/^\[|\]$/g, "").toUpperCase());
    let verified = !!para && quoteIn(quote, para.t);
    if (!verified) {
      const other = batch.find((p) => quoteIn(quote, p.t));
      if (other) { para = other; verified = true; }
    }
    if (!para) continue;
    const severity = (["alta", "media", "bassa"].includes(o.severity as string) ? o.severity : "media") as Severity;
    const proposal = str(o.proposal, 1200);
    const sourceIds = (Array.isArray(o.sources) ? o.sources : [])
      .map((s) => /^S(\d+)$/i.exec(String(s).trim()))
      .map((m) => (m ? sources[Number(m[1]) - 1]?.id : undefined))
      .filter((x): x is string => !!x);
    out.push({
      para, kind, severity, quote, verified,
      title: str(o.title, 140) || problem.slice(0, 80),
      problem, why: str(o.why, 1200),
      proposal: proposal && proposal.toLowerCase() !== "null" ? proposal : null,
      sourceIds: [...new Set(sourceIds)],
    });
    if (out.length >= max) break;
  }
  return out;
}

export function findingKey(kind: ReviewKind, paraHashV: string, quote: string): string {
  return cyrb53(`${kind}|${paraHashV}|${norm(quote)}`);
}

/** Nuove segnalazioni pronte da salvare, senza quelle già note (in qualsiasi stato). */
export function newFindings(parsed: ParsedFinding[], chapterId: string, existingKeys: Set<string>, at: string, schemaVersion: number): Finding[] {
  const seen = new Set(existingKeys);
  const out: Finding[] = [];
  for (const p of parsed) {
    const key = findingKey(p.kind, p.para.h, p.quote);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      schemaVersion, chapterId, kind: p.kind, severity: p.severity, quote: p.quote, verified: p.verified,
      paraHash: p.para.h, paraIndex: p.para.i, section: p.para.section,
      title: p.title, problem: p.problem, why: p.why, proposal: p.proposal, sourceIds: p.sourceIds,
      status: "open", history: [{ at, status: "open" }], key, runAt: at, updatedAt: at,
    });
  }
  return out;
}

/** Cambio di stato con una voce nello storico (al massimo 20 voci). */
export function transition(f: Finding, status: FindingStatus, at: string, note?: string): Finding {
  if (f.status === status && !note) return f;
  const ev: FindingEvent = note ? { at, status, note: note.slice(0, 500) } : { at, status };
  return { ...f, status, history: [...f.history, ev].slice(-20), updatedAt: at };
}

/** Il paragrafo segnalato non c'è più nel testo attuale (è stato riscritto o tolto). */
export function isStale(f: Pick<Finding, "paraHash">, currentHashes: Set<string>): boolean {
  return !currentHashes.has(f.paraHash);
}

export interface FindingFilter { chapterId?: string | null; kind?: ReviewKind | null; severity?: Severity | null; status?: FindingStatus | "active" | null; q?: string }

export function filterFindings<T extends { data: Finding }>(list: T[], f: FindingFilter): T[] {
  const fold = (s: string) => norm(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const q = fold(f.q ?? "");
  return list.filter(({ data: x }) =>
    (!f.chapterId || x.chapterId === f.chapterId) &&
    (!f.kind || x.kind === f.kind) &&
    (!f.severity || x.severity === f.severity) &&
    (!f.status || (f.status === "active" ? x.status === "open" || x.status === "accepted" : x.status === f.status)) &&
    (!q || fold(`${x.title} ${x.problem} ${x.quote} ${x.section}`).includes(q)));
}

/** Ordine: da valutare prima, poi per gravità, poi per capitolo e posizione nel testo. */
export function sortFindings<T extends { data: Finding }>(list: T[], chapterOrder: (id: string) => number): T[] {
  return list.slice().sort((a, b) =>
    STATUS_ORDER[a.data.status] - STATUS_ORDER[b.data.status] ||
    SEV_ORDER[a.data.severity] - SEV_ORDER[b.data.severity] ||
    chapterOrder(a.data.chapterId) - chapterOrder(b.data.chapterId) ||
    a.data.paraIndex - b.data.paraIndex);
}

export interface FindingCounts { open: number; openHigh: number; accepted: number; resolved: number; rejected: number }

export function countFindings(list: Array<{ data: Finding }>): FindingCounts {
  const c: FindingCounts = { open: 0, openHigh: 0, accepted: 0, resolved: 0, rejected: 0 };
  for (const { data: f } of list) {
    if (f.status === "open") { c.open++; if (f.severity === "alta") c.openHigh++; }
    else c[f.status]++;
  }
  return c;
}
