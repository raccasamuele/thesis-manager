/**
 * Glossario di simboli e unità (F5). Il codice trova nel testo le grandezze con unità, segnala le
 * scritture fuori norma o incoerenti e controlla le formule; Claude propone solo le voci del
 * glossario (simbolo, significato, unità), che lo studente conferma.
 */
import { parseUnit, checkFormula, sameDim, fmtDim, type FormulaCheck } from "./units";

export interface GlossaryEntry {
  schemaVersion: number;
  symbol: string;
  meaning: string;
  /** Unità SI scritta come nella tesi ("kWh", "W/(m²·K)"); "" per adimensionale o sigla. */
  unit: string;
  kind: "simbolo" | "sigla";
  chapterIds: string[];
  origin: "manuale" | "claude";
  createdAt: string;
  updatedAt: string;
}

export interface Formula {
  schemaVersion: number;
  name: string;
  expr: string;
  chapterId: string | null;
  createdAt: string;
  updatedAt: string;
}

/* ---------------- grandezze nel testo ---------------- */

export interface UnitHit { value: string; unit: string; text: string; index: number }

/** Scritture sbagliate frequenti → forma corretta. Solo casi non ambigui. */
export const MISSPELLED: Record<string, string> = {
  kw: "kW", Kw: "kW", KW: "kW", kwh: "kWh", Kwh: "kWh", KWh: "kWh", KWH: "kWh", kWH: "kWh", Mwh: "MWh", MWH: "MWh", mwh: "MWh", Gwh: "GWh", GWH: "GWh",
  kwp: "kWp", Kwp: "kWp", KWp: "kWp", KWP: "kWp", Kg: "kg", KG: "kg", Km: "km", KM: "km", Kj: "kJ", KJ: "kJ", kj: "kJ", sec: "s", secs: "s", hr: "h", hrs: "h", mt: "m", gr: "g", lt: "L", Lt: "L",
  mq: "m²", mc: "m³", Kpa: "kPa", KPa: "kPa", kpa: "kPa", Mpa: "MPa", mpa: "MPa", hz: "Hz", Khz: "kHz", KHz: "kHz", khz: "kHz", Mhz: "MHz", mhz: "MHz", Ghz: "GHz", ghz: "GHz", kva: "kVA", KVA: "kVA", Kva: "kVA",
};

const UNIT_RE = /(\d+(?:[.,]\d+)*)(\s?)((?:°C|°|%|€|[A-Za-zµμΩ]{1,5})(?:[²³⁻¹]+|\^-?\d)?(?:\s?[/·]\s?(?:\(?[A-Za-zµμΩ°]{1,4}(?:[²³⁻¹]+|\^-?\d)?(?:·[A-Za-zµμΩ°]{1,3}(?:[²³⁻¹]+)?)?\)?))?)(?![A-Za-zà-ù])/g;

/** Numeri seguiti da un'unità riconosciuta (o da una scrittura sbagliata nota). */
export function scanUnits(text: string): Array<UnitHit & { space: boolean }> {
  const out: Array<UnitHit & { space: boolean }> = [];
  for (const m of text.matchAll(UNIT_RE)) {
    const unit = m[3];
    if (!MISSPELLED[unit] && !parseUnit(unit)) continue;
    // lettere singole che in italiano sono anche parole o lettere d'elenco («da 3 a 5»)
    if (/^(a|d|l|t|C|F|H|S|T)$/.test(unit)) continue;
    out.push({ value: m[1], unit, text: m[0], index: m.index ?? 0, space: !!m[2] });
  }
  return out;
}

export type UnitIssueKind = "scrittura" | "spazio" | "incoerenza";
export interface UnitIssue { kind: UnitIssueKind; text: string; suggestion: string; chapterId: string; count: number }

/**
 * Problemi di scrittura delle unità in tutta la tesi: forme sbagliate («kw»), numero attaccato
 * all'unità («200kW»), la stessa unità scritta in modi diversi («kWh» e «kW·h»).
 */
export function unitIssues(chapters: Array<{ id: string; text: string }>): UnitIssue[] {
  const issues = new Map<string, UnitIssue>();
  const add = (k: string, v: Omit<UnitIssue, "count">) => { const cur = issues.get(k); if (cur) cur.count++; else issues.set(k, { ...v, count: 1 }); };
  const variants = new Map<string, Map<string, { chapterId: string; n: number }>>();
  for (const c of chapters) {
    for (const h of scanUnits(c.text)) {
      const fix = MISSPELLED[h.unit];
      if (fix) { add(`w:${c.id}:${h.unit}`, { kind: "scrittura", text: h.unit, suggestion: `Scrivi «${fix}».`, chapterId: c.id }); continue; }
      if (!h.space && !/^(%|°)$/.test(h.unit)) add(`s:${c.id}:${h.unit}`, { kind: "spazio", text: h.text, suggestion: `Tra numero e unità va uno spazio: «${h.value} ${h.unit}».`, chapterId: c.id });
      const u = parseUnit(h.unit);
      if (!u) continue;
      const key = `${u.dim.join(",")}|${u.factor.toPrecision(6)}`;
      const m = variants.get(key) ?? new Map();
      const norm = h.unit.replace(/\s/g, "");
      const cur = m.get(norm);
      if (cur) cur.n++; else m.set(norm, { chapterId: c.id, n: 1 });
      variants.set(key, m);
    }
  }
  for (const m of variants.values()) {
    if (m.size < 2) continue;
    const list = [...m.entries()].sort((a, b) => b[1].n - a[1].n);
    const [main] = list[0];
    for (const [v, info] of list.slice(1)) add(`i:${v}`, { kind: "incoerenza", text: v, suggestion: `Nel resto della tesi scrivi «${main}»: usa una sola forma.`, chapterId: info.chapterId });
  }
  return [...issues.values()];
}

/* ---------------- glossario ---------------- */

export interface GlossaryIssue { symbol: string; text: string }

export function glossaryIssues(entries: GlossaryEntry[]): GlossaryIssue[] {
  const out: GlossaryIssue[] = [];
  const bySym = new Map<string, GlossaryEntry[]>();
  for (const e of entries) bySym.set(e.symbol, [...(bySym.get(e.symbol) ?? []), e]);
  for (const [sym, list] of bySym) {
    if (list.length > 1) {
      const dims = list.map((e) => parseUnit(e.unit || "1")?.dim).filter(Boolean);
      const same = dims.length === list.length && dims.every((x) => sameDim(x!, dims[0]!));
      out.push({ symbol: sym, text: same ? `«${sym}» compare ${list.length} volte nel glossario.` : `«${sym}» indica grandezze diverse (${list.map((e) => e.meaning || "?").join(" / ")}): usa simboli distinti o un pedice.` });
    }
  }
  for (const e of entries) {
    if (e.kind === "simbolo" && e.unit && !parseUnit(e.unit)) out.push({ symbol: e.symbol, text: `Unità di «${e.symbol}» non riconosciuta: «${e.unit}». Usa le unità SI (es. kWh, W/m², m/s).` });
    const fix = MISSPELLED[e.unit];
    if (fix) out.push({ symbol: e.symbol, text: `Unità di «${e.symbol}»: scrivi «${fix}» invece di «${e.unit}».` });
  }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Simboli del glossario che compaiono nel testo di un capitolo (come parola a sé). */
export function symbolsIn(text: string, entries: GlossaryEntry[]): GlossaryEntry[] {
  return entries.filter((e) => e.symbol && new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRe(e.symbol)}(?![\\p{L}\\p{N}])`, "u").test(text));
}

export function unitMap(entries: GlossaryEntry[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const e of entries) if (e.kind === "simbolo" && !(e.symbol in m)) m[e.symbol] = e.unit;
  return m;
}

export function checkAll(formulas: Formula[], entries: GlossaryEntry[]): Map<Formula, FormulaCheck> {
  const units = unitMap(entries);
  return new Map(formulas.map((f) => [f, checkFormula(f.expr, units)]));
}

export const dimOf = (unit: string) => { const u = parseUnit(unit || "1"); return u ? fmtDim(u.dim) : null; };

/** Elenco dei simboli in Markdown (tabella), da incollare nella tesi. */
export function glossaryMarkdown(entries: GlossaryEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.kind.localeCompare(b.kind) || a.symbol.localeCompare(b.symbol, "it"));
  const sym = sorted.filter((e) => e.kind === "simbolo");
  const acr = sorted.filter((e) => e.kind === "sigla");
  const cell = (s: string) => s.replace(/\|/g, "\\|");
  const parts: string[] = [];
  if (sym.length) parts.push("## Elenco dei simboli", "", "| Simbolo | Grandezza | Unità |", "|---|---|---|", ...sym.map((e) => `| ${cell(e.symbol)} | ${cell(e.meaning)} | ${cell(e.unit || "–")} |`), "");
  if (acr.length) parts.push("## Sigle", "", "| Sigla | Significato |", "|---|---|", ...acr.map((e) => `| ${cell(e.symbol)} | ${cell(e.meaning)} |`), "");
  return parts.join("\n");
}

/* ---------------- proposta di Claude ---------------- */

export function glossaryPrompt(chapters: Array<{ n: number; title: string; text: string }>, known: string[]): string {
  return [
    "Dal testo della tesi qui sotto estrai i simboli delle grandezze fisiche o economiche (con significato e unità SI usata nel testo) e le sigle (con il significato per esteso).",
    "Usa solo ciò che compare nel testo: se un simbolo non ha un'unità esplicita e non è deducibile senza dubbi, lascia unit vuoto. Non inventare simboli.",
    known.length ? `Già nel glossario (non ripeterli): ${known.join(", ")}.` : "",
    "",
    ...chapters.map((c) => `=== Capitolo ${c.n}: ${c.title} ===\n${c.text}`),
    "",
    'Rispondi solo con JSON: {"entries":[{"symbol":"P","meaning":"potenza installata","unit":"kW","kind":"simbolo","chapter":2},{"symbol":"CER","meaning":"comunità energetica rinnovabile","unit":"","kind":"sigla","chapter":1}]}',
  ].filter((l) => l !== "").join("\n");
}

export interface ProposedEntry { symbol: string; meaning: string; unit: string; kind: GlossaryEntry["kind"]; chapterId: string | null; inText: boolean }

export function parseGlossary(raw: unknown, chapters: Array<{ id: string; n: number; text: string }>, known: Set<string>): ProposedEntry[] {
  const list = Array.isArray((raw as { entries?: unknown })?.entries) ? (raw as { entries: unknown[] }).entries : [];
  const seen = new Set<string>();
  const all = chapters.map((c) => c.text).join("\n");
  return list.flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const r = x as Record<string, unknown>;
    const symbol = typeof r.symbol === "string" ? r.symbol.trim().slice(0, 40) : "";
    const meaning = typeof r.meaning === "string" ? r.meaning.trim().slice(0, 200) : "";
    if (!symbol || !meaning || known.has(symbol) || seen.has(symbol)) return [];
    seen.add(symbol);
    const unit = typeof r.unit === "string" ? r.unit.trim().slice(0, 40) : "";
    const kind: GlossaryEntry["kind"] = r.kind === "sigla" ? "sigla" : "simbolo";
    const n = Number(r.chapter);
    const chapterId = Number.isInteger(n) ? chapters.find((c) => c.n === n)?.id ?? null : null;
    // il codice verifica che il simbolo compaia davvero nel testo
    const inText = new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRe(symbol)}(?![\\p{L}\\p{N}])`, "u").test(all);
    return [{ symbol, meaning, unit, kind, chapterId, inText }];
  }).slice(0, 80);
}
