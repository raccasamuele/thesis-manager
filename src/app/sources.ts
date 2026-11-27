/**
 * Biblioteca delle fonti (F2): aggiunta da Drive, dal computer o dai registri; testo dei PDF pagina
 * per pagina; metadati verificati con Crossref; scheda di Claude con citazioni verificate dal
 * codice; domande alla biblioteca con strumenti; esportazione.
 */
import { app, sourceDefaults } from "./state";
import { logAi } from "./aiLog";
import { cap } from "../runtime/caps";
import { downloadBytes, createTextFile } from "../sources/drive";
import { pdfPages, pdfPageImage } from "../sources/libs";
import { crossrefByDoi, registryAvailable } from "../sources/registry";
import {
  chunkPages, emptyPages, findDoi, normalizeDoi, pagesForPrompt, parseCard, searchPages, shortCite, CARD_INSTRUCTIONS,
  type Source, type RegistryMeta, type MetaOrigin,
} from "../core/sources";
import { cyrb53 } from "../core/text";
import type { DriveFile } from "../runtime/mcpResult";
import type { Doc } from "../data/store";

const isPdf = (s: Pick<Source, "file">) => !!s.file && (s.file.mimeType === "application/pdf" || /\.pdf$/i.test(s.file.fileName));
export const canRead = isPdf;

export function sampleError(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code === "rate_limited") return "Limite d'uso di Claude raggiunto: riprova più tardi.";
  if (code === "not_granted") return "Claude non è autorizzato in questa vista.";
  if (code === "invalid_json") return "La risposta di Claude non era completa: riprova.";
  if (code === "too_large" || code === "input_too_large") return "Il testo è troppo lungo per una sola richiesta.";
  return (e as Error)?.message && !code ? (e as Error).message : "Claude non ha risposto: riprova tra poco.";
}

/** Una fonte con lo stesso DOI o lo stesso titolo è già in biblioteca? */
export function findDuplicate(doi: string | null, title: string): Doc<Source> | undefined {
  const d = normalizeDoi(doi);
  const t = title.trim().toLowerCase();
  return app.data.sources.find((s) => (d && s.data.doi === d) || (t.length > 12 && s.data.title.trim().toLowerCase() === t));
}

function fromMeta(m: RegistryMeta, origin: MetaOrigin): Partial<Source> {
  return { title: m.title, authors: m.authors, year: m.year, venue: m.venue, doi: m.doi, url: m.url, type: m.type, abstract: m.abstract, openalexId: m.openalexId, citedBy: m.citedBy, oaUrl: m.oaUrl, origin };
}

export async function addFromRegistry(m: RegistryMeta, origin: MetaOrigin, extra: Partial<Source> = {}): Promise<string> {
  const dup = findDuplicate(m.doi, m.title);
  if (dup) return dup.id;
  return app.saveSource(null, { ...sourceDefaults(), ...fromMeta(m, origin), ...extra });
}

export async function addFromFile(file: Source["file"] & {}, extra: Partial<Source> = {}): Promise<string> {
  const existing = app.data.sources.find((s) => (file.fileId && s.data.file?.fileId === file.fileId) || (file.localPath && s.data.file?.localPath === file.localPath));
  if (existing) return existing.id;
  return app.saveSource(null, { ...sourceDefaults(), title: file.fileName.replace(/\.[a-z0-9]+$/i, ""), origin: "document", file, ...extra });
}

export const driveFileToSource = (f: DriveFile): Source["file"] & {} => ({ fileId: f.id, fileName: f.title, mimeType: f.mimeType, modifiedTime: f.modifiedTime });

async function bytesOf(s: Source): Promise<Uint8Array> {
  if (s.file?.fileId) return downloadBytes(s.file.fileId);
  if (s.file?.localPath) {
    const d = await cap("desktop");
    if (!d?.fs) throw new Error("I file del computer si leggono solo dall'app desktop.");
    return d.fs.readFile(s.file.localPath);
  }
  throw new Error("Nessun file collegato a questa fonte.");
}

/* ---------------- testo delle pagine ---------------- */

const pageCache = new Map<string, { hash: string; pages: string[] }>();

export async function loadPages(id: string): Promise<string[]> {
  const s = app.data.sources.find((x) => x.id === id)?.data;
  if (!s || !s.pageChunks) return [];
  const c = pageCache.get(id);
  if (c && c.hash === s.pagesHash) return c.pages;
  const pages: string[] = [];
  for (let n = 0; n < s.pageChunks; n++) {
    const d = (await app.store.get(app.p.sourcePages(id, n))) as { pages?: string[] } | undefined;
    if (!d?.pages) throw new Error("Il testo salvato di questa fonte è incompleto: rileggi il PDF.");
    pages.push(...d.pages);
  }
  pageCache.set(id, { hash: s.pagesHash ?? "", pages });
  return pages;
}

async function storePages(id: string, src: Source, pages: string[]): Promise<Partial<Source>> {
  const chunks = chunkPages(pages);
  for (let n = 0; n < chunks.length; n++) await app.store.set(app.p.sourcePages(id, n), { schemaVersion: 1, from: chunks.slice(0, n).reduce((a, c) => a + c.length, 0) + 1, pages: chunks[n] });
  for (let n = chunks.length; n < src.pageChunks; n++) await app.store.delete(app.p.sourcePages(id, n)).catch(() => undefined);
  const hash = cyrb53(pages.join("\f"));
  pageCache.set(id, { hash, pages: chunks.flat() });
  return { pageCount: pages.length, pageChunks: chunks.length, pagesHash: hash, emptyPages: emptyPages(pages) };
}

/**
 * Legge il PDF pagina per pagina e salva il testo. Se trova un DOI e il registro è raggiungibile,
 * prende i metadati da Crossref; altrimenti segna il DOI come «dal documento».
 */
export async function readPdf(id: string, onProgress?: (msg: string) => void): Promise<{ note: string; id: string }> {
  const doc = app.data.sources.find((x) => x.id === id);
  if (!doc) throw new Error("Fonte non trovata.");
  if (!isPdf(doc.data)) throw new Error("Per ora si leggono solo i PDF.");
  onProgress?.("Scarico il file…");
  const bytes = await bytesOf(doc.data);
  const pages = await pdfPages(bytes, (d, t) => onProgress?.(`Leggo la pagina ${d} di ${t}…`));
  const doi = doc.data.doi ?? findDoi(pages);
  // stesso DOI di una fonte già in biblioteca senza file (per esempio aggiunta dai registri): si uniscono
  const twin = doi ? app.data.sources.find((x) => x.id !== id && x.data.doi === normalizeDoi(doi) && !x.data.file) : undefined;
  const target = twin ?? doc;
  let s: Source = twin ? { ...twin.data, file: doc.data.file, chapterIds: [...new Set([...twin.data.chapterIds, ...doc.data.chapterIds])], notes: [twin.data.notes, doc.data.notes].filter(Boolean).join("\n\n") } : doc.data;
  onProgress?.("Salvo il testo…");
  const patch = await storePages(target.id, s, pages);
  s = { ...s, ...patch, transcribed: [], error: null };
  let note = `${pages.length} pagine lette`;
  if (twin) note += ", unite alla fonte già in biblioteca con lo stesso DOI";
  if (doi && s.origin !== "crossref" && s.origin !== "openalex") {
    s.doi = normalizeDoi(doi);
    if (await registryAvailable()) {
      try {
        onProgress?.("Verifico i metadati su Crossref…");
        const m = await crossrefByDoi(doi);
        s = { ...s, ...fromMeta(m, "crossref"), openalexId: s.openalexId, oaUrl: s.oaUrl };
        note += ", metadati da Crossref";
      } catch { note += ", DOI trovato ma non verificato"; }
    } else note += ", DOI trovato (da verificare nell'app desktop)";
  }
  if (patch.emptyPages?.length) note += `, ${patch.emptyPages.length} pagine senza testo`;
  await app.saveSource(target.id, s);
  if (twin) await app.deleteSource(id);
  return { note, id: target.id };
}

/** Verifica (o aggiorna) i metadati con Crossref a partire dal DOI. */
export async function verifyDoi(id: string, doi: string): Promise<void> {
  const doc = app.data.sources.find((x) => x.id === id);
  if (!doc) return;
  const m = await crossrefByDoi(doi);
  await app.saveSource(id, { ...doc.data, ...fromMeta(m, "crossref"), openalexId: doc.data.openalexId, oaUrl: doc.data.oaUrl ?? m.oaUrl });
}

/* ---------------- scheda ---------------- */

export function thesisContext(): string {
  const p = app.data.project;
  const st = app.data.start;
  const parts = [p?.title && `Titolo della tesi: ${p.title}`, p?.course && `Corso: ${p.course}`, st?.goal && `Obiettivo: ${st.goal}`];
  const ch = app.data.chapters.filter((c) => !c.data.missing).map((c) => c.data.title);
  if (ch.length) parts.push(`Capitoli: ${ch.join("; ")}`);
  return parts.filter(Boolean).join("\n") || "Tesi di laurea (argomento non indicato).";
}

export async function makeCard(id: string): Promise<string> {
  const sample = await cap("sample");
  if (!sample) throw new Error("Claude non è disponibile in questa vista.");
  const doc = app.data.sources.find((x) => x.id === id);
  if (!doc) throw new Error("Fonte non trovata.");
  const pages = await loadPages(id);
  if (!pages.length) throw new Error("Prima leggi il PDF.");
  const lim = await sample.limits().catch(() => null);
  const maxChars = Math.min(110_000, Math.floor(((lim?.maxPromptBytes ?? 200_000) - 8000) / 2));
  const { text, range } = pagesForPrompt(pages, maxChars);
  const input = `${CARD_INSTRUCTIONS}\n\n${thesisContext()}\n\nTesto della fonte:${text}`;
  let v: unknown;
  try { v = await sample.json(input, { modelTier: "default" }); } catch (e) { throw new Error(sampleError(e)); }
  const card = parseCard(v, pages, range, new Date().toISOString());
  const { meta, ...clean } = card;
  const cur = app.data.sources.find((x) => x.id === id)?.data ?? doc.data;
  const next: Source = { ...cur, card: clean, status: cur.status === "toread" ? "reading" : cur.status };
  // metadati dal documento solo se mancano e non vengono da un registro
  if (cur.origin === "document" || cur.origin === "manual") {
    if (meta.title && (!cur.title || cur.file?.fileName.startsWith(cur.title))) next.title = meta.title;
    if (!cur.authors.length && meta.authors.length) next.authors = meta.authors;
    if (!cur.year && meta.year) next.year = meta.year;
  }
  await app.saveSource(id, next);
  void logAi({ kind: "scheda", what: shortCite(next), tier: "default", inChars: input.length, outChars: JSON.stringify(v).length });
  const ok = clean.quotes.filter((q) => q.check !== "no").length;
  return `Scheda pronta: ${ok} citazioni su ${clean.quotes.length} trovate nel testo${range && range[1] < pages.length ? ` (lette le pagine ${range[0]}–${range[1]} di ${pages.length})` : ""}.`;
}

/* ---------------- pagine scansionate ---------------- */

export async function canTranscribe(): Promise<boolean> {
  const sample = await cap("sample");
  return !!(await sample?.limits().catch(() => null))?.images;
}

/** Claude trascrive il testo delle pagine senza testo (scansioni), fino a 6 per volta. */
export async function transcribePages(id: string, onProgress?: (msg: string) => void): Promise<string> {
  const sample = await cap("sample");
  const lim = await sample?.limits().catch(() => null);
  if (!sample || !lim?.images) throw new Error("Questa vista non può mandare immagini a Claude.");
  const doc = app.data.sources.find((x) => x.id === id);
  if (!doc) throw new Error("Fonte non trovata.");
  const todo = doc.data.emptyPages.filter((p) => !doc.data.transcribed.includes(p)).slice(0, Math.min(6, lim.images.maxCount));
  if (!todo.length) return "Nessuna pagina da trascrivere.";
  const bytes = await bytesOf(doc.data);
  const images: Blob[] = [];
  for (const p of todo) { onProgress?.(`Preparo la pagina ${p}…`); images.push(await pdfPageImage(bytes, p)); }
  onProgress?.("Claude legge le pagine…");
  const prompt = `Le immagini sono le pagine ${todo.join(", ")} (in quest'ordine) di un documento scansionato. Trascrivi fedelmente il testo di ciascuna, senza riassumere né correggere. Se una parte non si legge scrivi [illeggibile]. Rispondi solo con JSON: {"pages":[{"page":number,"text":string}]}`;
  let v: unknown;
  try { v = await sample.json(prompt, { images, modelTier: "default" }); } catch (e) { throw new Error(sampleError(e)); }
  const got = (Array.isArray((v as { pages?: unknown[] })?.pages) ? (v as { pages: Array<{ page?: number; text?: string }> }).pages : []).filter((x) => todo.includes(Number(x.page)) && typeof x.text === "string");
  const pages = [...(await loadPages(id))];
  for (const x of got) pages[Number(x.page) - 1] = String(x.text);
  const cur = app.data.sources.find((x) => x.id === id)!.data;
  const patch = await storePages(id, cur, pages);
  const transcribed = [...new Set([...cur.transcribed, ...got.map((x) => Number(x.page))])].sort((a, b) => a - b);
  await app.saveSource(id, { ...cur, ...patch, emptyPages: cur.emptyPages, transcribed });
  void logAi({ kind: "trascrizione", what: `${shortCite(cur)}, pagine ${todo.join(", ")}`, tier: "default", inChars: prompt.length, outChars: JSON.stringify(v).length });
  return `Trascritte ${got.length} pagine su ${todo.length}.`;
}

/* ---------------- domande alla biblioteca ---------------- */

export interface Answer { text: string; consulted: Array<{ id: string; cite: string; page: number }>; at: string }

export const ASK_INSTRUCTIONS = `Rispondi in italiano alla domanda dello studente usando SOLO le fonti della sua biblioteca, che leggi con gli strumenti.
Cerca con cerca_nelle_fonti, poi leggi le pagine utili con leggi_pagine. Ogni affermazione presa da una fonte va seguita dal riferimento nella forma [Autore anno, p. N].
Se le fonti non rispondono, dillo chiaramente: non usare conoscenze esterne e non inventare dati. Risposta breve: al massimo 250 parole.`;

export async function askLibrary(question: string, opts: { onText?: (t: string) => void; onTool?: (msg: string) => void; signal?: AbortSignal } = {}): Promise<Answer> {
  const sample = await cap("sample");
  if (!sample) throw new Error("Claude non è disponibile in questa vista.");
  const consulted = new Map<string, { id: string; cite: string; page: number }>();
  const { tools, readable } = libraryTools(consulted, opts.onTool);
  if (!readable.length) throw new Error("Nessuna fonte ha ancora il testo: apri una fonte e premi «Leggi il PDF».");
  const input = `${ASK_INSTRUCTIONS}\n\n${thesisContext()}\n\nDomanda: ${question}`;
  let text: string;
  try {
    const r = await sample(input, { tools, modelTier: "default", signal: opts.signal, onText: ({ text: t }: { text: string }) => opts.onText?.(t) });
    text = r.text;
  } catch (e) { throw new Error(sampleError(e)); }
  void logAi({ kind: "domanda", what: question, tier: "default", inChars: input.length, outChars: text.length });
  return { text, consulted: [...consulted.values()], at: new Date().toISOString() };
}

/** Strumenti per leggere la biblioteca (usati dalle domande e dall'assistente). */
export function libraryTools(consulted: Map<string, { id: string; cite: string; page: number }>, onTool?: (msg: string) => void) {
  const opts = { onTool };
  const readable = app.data.sources.filter((s) => s.data.pageChunks > 0 && s.data.status !== "discarded");
  const cite = (id: string) => shortCite(app.data.sources.find((s) => s.id === id)!.data);
  const tools = [
    {
      name: "elenco_fonti",
      description: "Elenca le fonti con testo disponibile: id, citazione breve, titolo, numero di pagine e riassunto della scheda se c'è.",
      inputSchema: { type: "object" as const, properties: {} },
      execute: async () => readable.map((s) => ({ id: s.id, citazione: cite(s.id), titolo: s.data.title, pagine: s.data.pageCount, riassunto: s.data.card?.summary ?? null })),
    },
    {
      name: "cerca_nelle_fonti",
      description: "Cerca parole chiave nel testo di tutte le fonti. Restituisce le pagine più pertinenti con un estratto.",
      inputSchema: { type: "object" as const, properties: { query: { type: "string", description: "parole chiave, anche in inglese" } }, required: ["query"] },
      execute: async (input: unknown) => {
        const q = String((input as { query?: string })?.query ?? "");
        opts.onTool?.(`Cerco «${q.slice(0, 60)}» nelle fonti…`);
        const hits: Array<{ id: string; citazione: string; pagina: number; estratto: string; score: number }> = [];
        for (const s of readable) {
          const pages = await loadPages(s.id).catch(() => []);
          for (const h of searchPages(pages, q, 3)) hits.push({ id: s.id, citazione: cite(s.id), pagina: h.page, estratto: h.excerpt, score: h.score });
        }
        return hits.sort((a, b) => b.score - a.score).slice(0, 8).map(({ score: _s, ...x }) => x);
      },
    },
    {
      name: "leggi_pagine",
      description: "Legge il testo di una fonte, al massimo 3 pagine consecutive.",
      inputSchema: { type: "object" as const, properties: { id: { type: "string" }, da: { type: "number" }, a: { type: "number" } }, required: ["id", "da"] },
      execute: async (input: unknown) => {
        const i = input as { id?: string; da?: number; a?: number };
        const s = readable.find((x) => x.id === i.id);
        if (!s) throw new Error("Fonte inesistente: usa un id di elenco_fonti.");
        const pages = await loadPages(s.id);
        const from = Math.max(1, Math.floor(Number(i.da) || 1));
        const to = Math.min(pages.length, Math.max(from, Math.min(from + 2, Math.floor(Number(i.a) || from))));
        opts.onTool?.(`Leggo ${cite(s.id)}, p. ${from}${to > from ? `–${to}` : ""}…`);
        const out = [];
        for (let p = from; p <= to; p++) { consulted.set(`${s.id}:${p}`, { id: s.id, cite: cite(s.id), page: p }); out.push({ pagina: p, testo: pages[p - 1].slice(0, 6000) }); }
        return { citazione: cite(s.id), pagine: out };
      },
    },
  ];
  return { tools, readable };
}

/* ---------------- esportazione ---------------- */

export async function saveTextToDrive(name: string, text: string, mime: string): Promise<string> {
  const f = await createTextFile(name, app.data.project?.driveFolderId ?? null, text, mime);
  return f.title;
}

/** Salva sul computer; se l'estensione è rifiutata (come .bib, PLAN §4 T09) riprova come .txt. */
export async function saveToComputer(name: string, text: string, mime: string): Promise<"saved" | "declined" | "txt"> {
  const dl = await cap("downloads");
  if (!dl) throw new Error("Il download non è disponibile in questa vista.");
  const attempt = async (filename: string) => dl.save({ filename, data: new Blob([text], { type: mime }) });
  try { await attempt(name); return "saved"; } catch (e) {
    const code = (e as { code?: string })?.code ?? "";
    if (code === "declined" || code === "dismissed" || code === "cancelled") return "declined";
    if (code === "rejected_extension" || code === "rejected_type") {
      try { await attempt(name.replace(/\.[a-z]+$/i, "") + ".txt"); return "txt"; } catch (e2) {
        const c2 = (e2 as { code?: string })?.code ?? "";
        if (c2 === "declined" || c2 === "dismissed" || c2 === "cancelled") return "declined";
        throw new Error("Download non riuscito.");
      }
    }
    throw new Error("Download non riuscito" + (code ? ` (${code})` : "") + ".");
  }
}
