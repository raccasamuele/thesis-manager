/**
 * Librerie esterne caricate da cdnjs solo quando servono (mai incluse nel file dell'app).
 * Gli indirizzi sono quelli dichiarati nel manifest `thesis-manager-manifest`.
 */
import type { DocxDeps, ZipLike } from "../core/docx";

export const LIBS = {
  jszip: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
  xlsx: "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
  pdfjs: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/",
} as const;

const loading = new Map<string, Promise<void>>();

export function loadScript(src: string): Promise<void> {
  let p = loading.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { loading.delete(src); reject(new Error("Libreria non raggiungibile: " + src)); };
      document.head.append(s);
    });
    loading.set(src, p);
  }
  return p;
}

type JSZipCtor = { loadAsync(data: ArrayBuffer | Uint8Array): Promise<ZipLike> };

/** Dipendenze del lettore .docx nel browser: JSZip da cdnjs e DOMParser. */
export async function browserDocxDeps(): Promise<DocxDeps> {
  await loadScript(LIBS.jszip);
  const JSZip = (window as unknown as { JSZip?: JSZipCtor }).JSZip;
  if (!JSZip) throw new Error("JSZip non disponibile.");
  return {
    loadZip: (data) => JSZip.loadAsync(data),
    parseXml: (xml) => new DOMParser().parseFromString(xml, "application/xml"),
  };
}

type XlsxLib = {
  read(data: Uint8Array, opts: { type: "array"; cellDates?: boolean; sheetRows?: number }): { SheetNames: string[]; Sheets: Record<string, unknown> };
  utils: { sheet_to_json(ws: unknown, opts: { header: 1; raw: false; defval: string; blankrows?: boolean }): unknown[][] };
};

/** Prime righe del primo foglio di un file Excel/ODS (SheetJS da cdnjs, caricato solo qui). */
export async function readWorkbook(bytes: Uint8Array, maxRows = 200): Promise<{ sheet: string; rows: string[][]; sheets: number }> {
  await loadScript(LIBS.xlsx);
  const X = (window as unknown as { XLSX?: XlsxLib }).XLSX;
  if (!X) throw new Error("Lettore di fogli di calcolo non disponibile.");
  const wb = X.read(bytes, { type: "array", sheetRows: maxRows });
  const name = wb.SheetNames[0];
  const rows = (X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: "", blankrows: false }) as unknown[][]).map((r) => r.map((c) => String(c ?? "")));
  return { sheet: name, rows, sheets: wb.SheetNames.length };
}

/* ---------------- PDF (pdf.js 3.11.174, worker caricato come script come nello spike) ---------------- */

interface PdfPage {
  getTextContent(): Promise<{ items: Array<{ str?: string; hasEOL?: boolean }> }>;
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> };
}
interface PdfDoc { numPages: number; getPage(n: number): Promise<PdfPage>; destroy(): Promise<void> }
type PdfLib = { getDocument(o: Record<string, unknown>): { promise: Promise<PdfDoc> }; GlobalWorkerOptions: { workerSrc: string } };

let pdfjs: Promise<PdfLib> | null = null;
function ensurePdfjs(): Promise<PdfLib> {
  if (!pdfjs) pdfjs = (async () => {
    await loadScript(LIBS.pdfjs + "pdf.worker.min.js");
    await loadScript(LIBS.pdfjs + "pdf.min.js");
    const lib = (window as unknown as { pdfjsLib?: PdfLib }).pdfjsLib;
    if (!lib) throw new Error("Lettore PDF non disponibile.");
    lib.GlobalWorkerOptions.workerSrc = LIBS.pdfjs + "pdf.worker.min.js";
    return lib;
  })().catch((e) => { pdfjs = null; throw e; });
  return pdfjs;
}

async function openPdf(bytes: Uint8Array): Promise<PdfDoc> {
  const lib = await ensurePdfjs();
  try {
    return await lib.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true }).promise;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    throw new Error(name === "PasswordException" ? "Il PDF è protetto da password." : "Il file non sembra un PDF leggibile.");
  }
}

/** Testo pagina per pagina (il connettore Drive perde i numeri di pagina: PLAN §4 T04). */
export async function pdfPages(bytes: Uint8Array, onProgress?: (done: number, total: number) => void): Promise<string[]> {
  const doc = await openPdf(bytes);
  const pages: string[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      pages.push(tc.items.map((it) => (it.str ?? "") + (it.hasEOL ? "\n" : " ")).join(""));
      onProgress?.(p, doc.numPages);
    }
  } finally { void doc.destroy(); }
  return pages;
}

/** Immagine di una pagina (per le pagine scansionate da far leggere a Claude). */
export async function pdfPageImage(bytes: Uint8Array, pageNo: number, maxSide = 1600): Promise<Blob> {
  const doc = await openPdf(bytes);
  try {
    const page = await doc.getPage(pageNo);
    const v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, maxSide / Math.max(v1.width, v1.height));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas non disponibile.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Immagine non creata."))), "image/jpeg", 0.85));
  } finally { void doc.destroy(); }
}
