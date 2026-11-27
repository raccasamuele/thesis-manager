/**
 * Fonti (PLAN §5, F2): modello, metadati dai registri, verifica delle citazioni, esportazione.
 * Funzioni pure. Principio §2.2: i metadati vengono dal testo della fonte o dai registri; ogni
 * citazione riportata da Claude si verifica qui, nel codice, contro il testo della pagina.
 */

export type SourceType = "article" | "book" | "chapter" | "conference" | "report" | "thesis" | "standard" | "web" | "other";
export type ReadingStatus = "toread" | "reading" | "read" | "discarded";
/** Da dove vengono i metadati: registro (verificati), testo del documento, inseriti a mano. */
export type MetaOrigin = "crossref" | "openalex" | "document" | "manual";
export type QuoteCheck = "ok" | "moved" | "no";

export interface SourceFile {
  fileId?: string;
  localPath?: string;
  fileName: string;
  mimeType?: string;
  modifiedTime?: string | null;
}

export interface KeyQuote {
  text: string;
  /** Pagina indicata da Claude (numero del PDF, da 1). */
  page: number | null;
  why: string;
  check: QuoteCheck;
  /** Pagina dove il codice l'ha trovata davvero. */
  foundPage: number | null;
}

/** Scheda strutturata scritta da Claude (interpretazione), con citazioni verificate dal codice. */
export interface SourceCard {
  summary: string | null;
  question: string | null;
  method: string | null;
  data: string | null;
  results: string | null;
  limits: string | null;
  relevance: string | null;
  quotes: KeyQuote[];
  unreadablePages: number[];
  /** Pagine lette per scrivere la scheda (se il PDF era troppo lungo, solo le prime). */
  pagesRead: [number, number] | null;
  at: string;
}

export interface Source {
  schemaVersion: number;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string | null;
  url: string | null;
  type: SourceType;
  abstract: string;
  origin: MetaOrigin;
  openalexId: string | null;
  citedBy: number | null;
  oaUrl: string | null;
  file: SourceFile | null;
  pageCount: number | null;
  /** Numero di documenti `sourcePages/<id>-<n>` salvati. */
  pageChunks: number;
  pagesHash: string | null;
  emptyPages: number[];
  /** Pagine scansionate il cui testo è stato trascritto da Claude dalle immagini (non dal PDF). */
  transcribed: number[];
  status: ReadingStatus;
  chapterIds: string[];
  tags: string[];
  notes: string;
  card: SourceCard | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  article: "Articolo", book: "Libro", chapter: "Capitolo di libro", conference: "Atti di convegno", report: "Rapporto",
  thesis: "Tesi", standard: "Norma", web: "Pagina web", other: "Altro",
};
export const READING_LABEL: Record<ReadingStatus, string> = { toread: "Da leggere", reading: "In lettura", read: "Letta", discarded: "Scartata" };
export const ORIGIN_LABEL: Record<MetaOrigin, string> = {
  crossref: "Metadati da Crossref", openalex: "Metadati da OpenAlex", document: "Metadati dal documento, non verificati", manual: "Metadati inseriti a mano, non verificati",
};

/* ---------------- DOI ---------------- */

/** DOI in forma canonica (minuscolo, senza prefisso), o null. */
export function normalizeDoi(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = String(s).trim().match(/10\.\d{4,9}\/[^\s"<>]+/i);
  if (!m) return null;
  return m[0].replace(/[).,;\]]+$/, "").toLowerCase();
}

/** Primo DOI che compare nelle prime pagine del testo. */
export function findDoi(pages: string[], maxPages = 3): string | null {
  for (const p of pages.slice(0, maxPages)) {
    const m = p.match(/(?:doi(?:\.org)?[:/\s]*|https?:\/\/(?:dx\.)?doi\.org\/)(10\.\d{4,9}\/[^\s"<>]+)/i) ?? p.match(/\b(10\.\d{4,9}\/[^\s"<>]+)/);
    if (m) return normalizeDoi(m[1]);
  }
  return null;
}

/* ---------------- registri ---------------- */

export interface RegistryMeta {
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string | null;
  url: string | null;
  type: SourceType;
  abstract: string;
  openalexId: string | null;
  citedBy: number | null;
  oaUrl: string | null;
}

const str = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) && typeof v[0] === "string" ? v[0] : "");
const httpsOrNull = (v: unknown): string | null => (typeof v === "string" && v.startsWith("https://") ? v : null);

function crossrefType(t: string): SourceType {
  if (t === "journal-article") return "article";
  if (t === "book" || t === "monograph" || t === "edited-book") return "book";
  if (t === "book-chapter") return "chapter";
  if (t === "proceedings-article") return "conference";
  if (t === "report") return "report";
  if (t === "dissertation") return "thesis";
  if (t === "standard") return "standard";
  return "other";
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** Risposta di api.crossref.org/works/<doi> → metadati. */
export function parseCrossref(json: unknown): RegistryMeta | null {
  const m = (json as { message?: Record<string, unknown> })?.message;
  if (!m || typeof m !== "object") return null;
  const authors = Array.isArray(m.author)
    ? (m.author as Array<Record<string, unknown>>).map((a) => [str(a.given), str(a.family)].filter(Boolean).join(" ") || str(a.name)).filter(Boolean)
    : [];
  const dp = ((m.issued ?? m.published ?? m["published-print"] ?? m["published-online"]) as { "date-parts"?: number[][] } | undefined)?.["date-parts"]?.[0]?.[0];
  const doi = normalizeDoi(str(m.DOI));
  return {
    title: stripTags(str(m.title)) || "Senza titolo",
    authors,
    year: typeof dp === "number" ? dp : null,
    venue: stripTags(str(m["container-title"]) || str(m.publisher)),
    doi,
    url: doi ? `https://doi.org/${doi}` : httpsOrNull(m.URL),
    type: crossrefType(str(m.type)),
    abstract: stripTags(str(m.abstract)),
    openalexId: null,
    citedBy: typeof m["is-referenced-by-count"] === "number" ? (m["is-referenced-by-count"] as number) : null,
    oaUrl: null,
  };
}

function openalexType(t: string): SourceType {
  if (t === "article" || t === "review" || t === "letter") return "article";
  if (t === "book") return "book";
  if (t === "book-chapter") return "chapter";
  if (t === "report") return "report";
  if (t === "dissertation") return "thesis";
  if (t === "standard") return "standard";
  return "other";
}

/** L'abstract di OpenAlex arriva come indice invertito parola → posizioni. */
export function abstractFromInverted(idx: unknown): string {
  if (!idx || typeof idx !== "object") return "";
  const words: string[] = [];
  for (const [w, pos] of Object.entries(idx as Record<string, number[]>)) if (Array.isArray(pos)) for (const p of pos) if (Number.isInteger(p) && p >= 0 && p < 5000) words[p] = w;
  return words.filter((w) => w != null).join(" ");
}

export function parseOpenAlexWork(w: Record<string, unknown>): RegistryMeta {
  const loc = (w.primary_location ?? {}) as Record<string, unknown>;
  const src = (loc.source ?? {}) as Record<string, unknown>;
  const oa = (w.open_access ?? {}) as Record<string, unknown>;
  const authors = Array.isArray(w.authorships)
    ? (w.authorships as Array<Record<string, unknown>>).map((a) => str((a.author as Record<string, unknown> | undefined)?.display_name)).filter(Boolean)
    : [];
  const doi = normalizeDoi(str(w.doi));
  return {
    title: stripTags(str(w.display_name) || str(w.title)) || "Senza titolo",
    authors,
    year: typeof w.publication_year === "number" ? w.publication_year : null,
    venue: str(src.display_name),
    doi,
    url: doi ? `https://doi.org/${doi}` : httpsOrNull(loc.landing_page_url),
    type: openalexType(str(w.type)),
    abstract: abstractFromInverted(w.abstract_inverted_index),
    openalexId: str(w.id).replace(/^https:\/\/openalex\.org\//, "") || null,
    citedBy: typeof w.cited_by_count === "number" ? w.cited_by_count : null,
    oaUrl: httpsOrNull(oa.oa_url),
  };
}

/** Risposta di api.openalex.org/works?search=… → risultati. */
export function parseOpenAlexList(json: unknown): { total: number; results: RegistryMeta[] } {
  const j = json as { meta?: { count?: number }; results?: unknown[] };
  const results = Array.isArray(j?.results) ? j.results.filter((r): r is Record<string, unknown> => !!r && typeof r === "object").map(parseOpenAlexWork) : [];
  return { total: typeof j?.meta?.count === "number" ? j.meta.count : results.length, results };
}

/** Il browser integrato restituisce la pagina come testo con un'intestazione: il JSON va dal primo { all'ultima }. */
export function jsonFromPageText(text: string): unknown {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("Il registro non ha restituito dati leggibili.");
  return JSON.parse(text.slice(a, b + 1));
}

export const OPENALEX_SELECT = "id,doi,display_name,publication_year,type,authorships,primary_location,open_access,cited_by_count,abstract_inverted_index";
export function openalexSearchUrl(query: string, opts: { perPage?: number; fromYear?: number | null } = {}): string {
  const filter = opts.fromYear ? `&filter=from_publication_date:${opts.fromYear}-01-01` : "";
  return `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${opts.perPage ?? 10}&select=${OPENALEX_SELECT}${filter}`;
}
export const crossrefUrl = (doi: string) => `https://api.crossref.org/works/${encodeURIComponent(doi)}`;

/* ---------------- testo delle pagine ---------------- */

/** Raggruppa le pagine in blocchi sotto `maxBytes` (limite del documento nel database). */
export function chunkPages(pages: string[], maxBytes = 180_000): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  let size = 0;
  const enc = new TextEncoder();
  for (const raw of pages) {
    let p = raw;
    let b = enc.encode(p).length;
    if (b > maxBytes) { p = p.slice(0, Math.floor(maxBytes / 4)); b = enc.encode(p).length; }
    if (cur.length && size + b + 16 > maxBytes) { out.push(cur); cur = []; size = 0; }
    cur.push(p);
    size += b + 16;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Testo per Claude con il numero di pagina davanti a ogni pagina, entro `maxChars`. */
export function pagesForPrompt(pages: string[], maxChars: number, from = 1): { text: string; range: [number, number] | null } {
  let text = "";
  let last = 0;
  for (let i = from - 1; i < pages.length; i++) {
    const block = `\n[p. ${i + 1}]\n${pages[i].trim()}\n`;
    if (text.length + block.length > maxChars && last) break;
    text += block.length > maxChars ? block.slice(0, maxChars) : block;
    last = i + 1;
  }
  return { text, range: last ? [from, last] : null };
}

/** Pagine quasi vuote: probabilmente scansioni senza testo. */
export function emptyPages(pages: string[], minChars = 25): number[] {
  return pages.map((p, i) => (p.replace(/\s+/g, "").length < minChars ? i + 1 : 0)).filter(Boolean);
}

/* ---------------- verifica delle citazioni ---------------- */

/** Normalizza per il confronto: legature, trattini a fine riga, virgolette, spazi, maiuscole. */
export function normText(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[­]/g, "")
    .replace(/(\w)-\s*\n\s*(\w)/g, "$1$2")
    .replace(/[‘’‚‛′`]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Le parti di una citazione separate da «…» o «...» devono comparire in ordine. */
function containsQuote(page: string, quote: string): boolean {
  const parts = normText(quote).replace(/^"|"$/g, "").split(/\s*(?:\.\.\.|…|\[\.\.\.\]|\[…\])\s*/).map((x) => x.trim()).filter((x) => x.length > 0);
  if (!parts.length) return false;
  let from = 0;
  for (const part of parts) {
    const i = page.indexOf(part, from);
    if (i < 0) return false;
    from = i + part.length;
  }
  return true;
}

/**
 * Verifica una citazione contro il testo: «ok» se è sulla pagina indicata, «moved» se è su un'altra
 * pagina, «no» se non si trova. Le citazioni troppo corte (meno di 4 parole) non contano come verificate.
 */
export function verifyQuote(quote: string, pages: string[], page: number | null): { check: QuoteCheck; foundPage: number | null } {
  if (normText(quote).split(" ").length < 4) return { check: "no", foundPage: null };
  const norm = pages.map(normText);
  if (page && page >= 1 && page <= norm.length && containsQuote(norm[page - 1], quote)) return { check: "ok", foundPage: page };
  // a cavallo tra due pagine
  const across = (i: number) => i + 1 < norm.length && !containsQuote(norm[i + 1], quote) && containsQuote(norm[i] + " " + norm[i + 1], quote);
  if (page && page >= 1 && across(page - 1)) return { check: "ok", foundPage: page };
  for (let i = 0; i < norm.length; i++) if (containsQuote(norm[i], quote) || across(i)) return { check: "moved", foundPage: i + 1 };
  return { check: "no", foundPage: null };
}

export const QUOTE_CHECK_LABEL: Record<QuoteCheck, string> = { ok: "Verificata", moved: "Trovata su un'altra pagina", no: "Non trovata nel testo" };

/* ---------------- ricerca nel testo (per le domande alla biblioteca) ---------------- */

const STOP = new Set("il lo la i gli le un uno una di a da in con su per tra fra e o che del della dei delle degli nel nella nei sul sulla al alla ai è sono come non più the of and to in for on with by is are a an from at as or that this be".split(" "));

export function keywords(q: string): string[] {
  return [...new Set(normText(q).replace(/[^\p{L}\p{N}\s-]/gu, " ").split(" ").filter((w) => w.length > 2 && !STOP.has(w)))].slice(0, 12);
}

/** Pagine che contengono più parole della domanda, con un estratto. */
export function searchPages(pages: string[], query: string, limit = 5): Array<{ page: number; score: number; excerpt: string }> {
  const kw = keywords(query);
  if (!kw.length) return [];
  const out: Array<{ page: number; score: number; excerpt: string }> = [];
  pages.forEach((p, i) => {
    const n = normText(p);
    let score = 0;
    let first = -1;
    for (const k of kw) {
      let idx = n.indexOf(k);
      if (idx >= 0 && (first < 0 || idx < first)) first = idx;
      let c = 0;
      while (idx >= 0 && c < 20) { c++; idx = n.indexOf(k, idx + k.length); }
      if (c) score += 1 + Math.log(c);
    }
    if (score > 0) out.push({ page: i + 1, score, excerpt: n.slice(Math.max(0, first - 160), first + 440) });
  });
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/* ---------------- filtri ---------------- */

export interface SourceFilter {
  q?: string;
  status?: ReadingStatus | "";
  chapterId?: string | "" | "none";
  type?: SourceType | "";
}

export function filterSources<T extends { data: Source }>(list: T[], f: SourceFilter): T[] {
  const kw = f.q ? normText(f.q).split(" ").filter(Boolean) : [];
  return list.filter(({ data: s }) => {
    if (f.status && s.status !== f.status) return false;
    if (f.type && s.type !== f.type) return false;
    if (f.chapterId === "none" && s.chapterIds.length) return false;
    if (f.chapterId && f.chapterId !== "none" && !s.chapterIds.includes(f.chapterId)) return false;
    if (kw.length) {
      const hay = normText([s.title, s.authors.join(" "), s.venue, s.doi ?? "", s.tags.join(" "), s.notes, String(s.year ?? "")].join(" "));
      if (!kw.every((k) => hay.includes(k))) return false;
    }
    return true;
  });
}

/* ---------------- citazione breve ed esportazione ---------------- */

function family(a: string): string {
  const parts = a.trim().split(/\s+/);
  return parts[parts.length - 1] ?? a;
}

/** «Rossi et al., 2021». */
export function shortCite(s: Pick<Source, "authors" | "year" | "title">): string {
  const y = s.year ?? "s.d.";
  if (!s.authors.length) return `${s.title.slice(0, 40)}, ${y}`;
  if (s.authors.length === 1) return `${family(s.authors[0])}, ${y}`;
  if (s.authors.length === 2) return `${family(s.authors[0])} e ${family(s.authors[1])}, ${y}`;
  return `${family(s.authors[0])} et al., ${y}`;
}

function asciiKey(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "");
}

/** Chiavi BibTeX uniche: cognome + anno + prima parola significativa del titolo. */
export function citeKeys(list: Array<Pick<Source, "authors" | "year" | "title">>): string[] {
  const used = new Map<string, number>();
  return list.map((s) => {
    const a = asciiKey(family(s.authors[0] ?? "anon")).toLowerCase() || "anon";
    const w = asciiKey(s.title.split(/\s+/).find((x) => x.length > 3 && !STOP.has(x.toLowerCase())) ?? "").toLowerCase();
    const base = `${a}${s.year ?? ""}${w}`;
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    return n ? `${base}${String.fromCharCode(97 + ((n - 1) % 26))}` : base;
  });
}

const BIB_TYPE: Record<SourceType, string> = { article: "article", book: "book", chapter: "incollection", conference: "inproceedings", report: "techreport", thesis: "phdthesis", standard: "misc", web: "misc", other: "misc" };
const bibEsc = (s: string) => s.replace(/[{}\\]/g, "").replace(/([&%$#_])/g, "\\$1");

export function toBibtex(list: Source[]): string {
  const keys = citeKeys(list);
  return list.map((s, i) => {
    const f: Array<[string, string]> = [["title", `{${bibEsc(s.title)}}`]];
    if (s.authors.length) f.push(["author", bibEsc(s.authors.join(" and "))]);
    if (s.year) f.push(["year", String(s.year)]);
    if (s.venue) f.push([s.type === "article" ? "journal" : s.type === "chapter" || s.type === "conference" ? "booktitle" : "publisher", bibEsc(s.venue)]);
    if (s.doi) f.push(["doi", s.doi]);
    if (s.url) f.push(["url", s.url]);
    return `@${BIB_TYPE[s.type]}{${keys[i]},\n${f.map(([k, v]) => `  ${k} = {${v}}`).join(",\n")}\n}`;
  }).join("\n\n") + "\n";
}

const RIS_TYPE: Record<SourceType, string> = { article: "JOUR", book: "BOOK", chapter: "CHAP", conference: "CPAPER", report: "RPRT", thesis: "THES", standard: "STAND", web: "ELEC", other: "GEN" };

export function toRis(list: Source[]): string {
  return list.map((s) => {
    const l: string[] = [`TY  - ${RIS_TYPE[s.type]}`, `TI  - ${s.title}`];
    for (const a of s.authors) l.push(`AU  - ${a}`);
    if (s.year) l.push(`PY  - ${s.year}`);
    if (s.venue) l.push(`${s.type === "article" ? "JO" : "PB"}  - ${s.venue}`);
    if (s.doi) l.push(`DO  - ${s.doi}`);
    if (s.url) l.push(`UR  - ${s.url}`);
    l.push("ER  - ");
    return l.join("\r\n");
  }).join("\r\n\r\n") + "\r\n";
}

/* ---------------- confronto ---------------- */

export const COMPARE_FIELDS: Array<[keyof Pick<SourceCard, "question" | "method" | "data" | "results" | "limits" | "relevance">, string]> = [
  ["question", "Domanda"], ["method", "Metodo"], ["data", "Dati"], ["results", "Risultati"], ["limits", "Limiti"], ["relevance", "Utilità per la tesi"],
];

/** Tabella di confronto dalle schede: una riga per fonte. Le celle vuote restano «—». */
export function compareRows(list: Source[], fields = COMPARE_FIELDS.map((f) => f[0])): string[][] {
  return list.map((s) => [shortCite(s), ...fields.map((k) => s.card?.[k]?.trim() || "—")]);
}

export function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map((c) => (/[";\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(";")).join("\r\n") + "\r\n";
}

export function toMarkdownTable(rows: string[][]): string {
  const esc = (c: string) => c.replace(/\|/g, "\\|").replace(/\n+/g, " ");
  const [head, ...body] = rows;
  return [`| ${head.map(esc).join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...body.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n") + "\n";
}

/* ---------------- scheda scritta da Claude ---------------- */

export const CARD_INSTRUCTIONS = `Sei un assistente di ricerca per una tesi di laurea. Leggi il testo della fonte qui sotto (ogni pagina è preceduta da [p. N]) e compila una scheda in italiano.
Regole:
- Usa solo ciò che c'è nel testo. Se un campo non si ricava dal testo, metti null. Non inventare numeri, autori o risultati.
- "quotes": da 3 a 6 citazioni LETTERALI copiate esattamente dal testo (stessa lingua, stesse parole, almeno 8 parole ciascuna), con il numero della pagina [p. N] dove si trovano e il motivo per cui contano.
- "unreadablePages": numeri delle pagine senza testo leggibile.
- "relevance": in che modo la fonte serve alla tesi descritta, in una o due frasi; null se non si capisce.
Rispondi solo con JSON: {"summary":string|null,"question":string|null,"method":string|null,"data":string|null,"results":string|null,"limits":string|null,"relevance":string|null,"quotes":[{"text":string,"page":number,"why":string}],"unreadablePages":number[],"title":string|null,"authors":string[],"year":number|null}`;

const strOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 2000) : null);

/** Scheda dalla risposta di Claude; ogni citazione è verificata contro il testo delle pagine. */
export function parseCard(json: unknown, pages: string[], range: [number, number] | null, at: string): SourceCard & { meta: { title: string | null; authors: string[]; year: number | null } } {
  const j = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const quotes: KeyQuote[] = (Array.isArray(j.quotes) ? j.quotes : []).slice(0, 8).flatMap((q) => {
    const o = q as Record<string, unknown>;
    const text = typeof o?.text === "string" ? o.text.trim().slice(0, 800) : "";
    if (!text) return [];
    const page = Number.isInteger(o.page) ? (o.page as number) : null;
    const v = verifyQuote(text, pages, page);
    return [{ text, page, why: typeof o.why === "string" ? o.why.slice(0, 400) : "", check: v.check, foundPage: v.foundPage }];
  });
  return {
    summary: strOrNull(j.summary), question: strOrNull(j.question), method: strOrNull(j.method), data: strOrNull(j.data),
    results: strOrNull(j.results), limits: strOrNull(j.limits), relevance: strOrNull(j.relevance),
    quotes,
    unreadablePages: Array.isArray(j.unreadablePages) ? j.unreadablePages.filter((n): n is number => Number.isInteger(n)).slice(0, 200) : [],
    pagesRead: range, at,
    meta: {
      title: strOrNull(j.title),
      authors: Array.isArray(j.authors) ? j.authors.filter((a): a is string => typeof a === "string" && !!a.trim()).slice(0, 30) : [],
      year: Number.isInteger(j.year) && (j.year as number) > 1500 && (j.year as number) < 2100 ? (j.year as number) : null,
    },
  };
}
