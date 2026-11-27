/**
 * Librerie esterne caricate da cdnjs solo quando servono (mai incluse nel file dell'app).
 * Gli indirizzi sono quelli dichiarati nel manifest `thesis-manager-manifest`.
 */
import type { DocxDeps, ZipLike } from "../core/docx";

export const LIBS = {
  jszip: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
  xlsx: "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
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
