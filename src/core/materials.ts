/**
 * Materiali dei risultati (fogli di calcolo, CSV, grafici) collegati ai capitoli.
 * Regola deterministica: un materiale è «da aggiornare nella tesi» se il file è stato modificato
 * dopo l'ultima volta che hai segnato di averlo riportato nella tesi.
 */
export type MaterialKind = "sheet" | "xlsx" | "csv" | "image" | "other";
export type MaterialRole = "tabella" | "grafico" | "dati";

export interface MaterialSource {
  /** Google Drive */
  fileId?: string;
  /** Cartella del computer (app desktop) */
  localPath?: string;
  fileName: string;
  mimeType?: string;
}

export interface Material {
  schemaVersion: number;
  title: string;
  kind: MaterialKind;
  role: MaterialRole;
  chapterId: string | null;
  source: MaterialSource;
  note: string;
  /** Ultima modifica del file vista dall'app (ISO). */
  modifiedTime: string | null;
  /** Quando hai segnato che la versione nella tesi è aggiornata (ISO). */
  inThesisAt: string | null;
  /** Anteprima compatta: prime righe e colonne, solo per fogli e CSV. */
  preview: { rows: string[][]; totalRows: number; totalCols: number; sheet?: string } | null;
  checkedAt: string | null;
  error: string | null;
  createdAt: string;
}

export type MaterialState = "ok" | "stale" | "unknown" | "error";

export function materialState(m: Pick<Material, "modifiedTime" | "inThesisAt" | "error">): MaterialState {
  if (m.error) return "error";
  if (!m.modifiedTime) return "unknown";
  if (!m.inThesisAt) return "stale";
  return Date.parse(m.modifiedTime) > Date.parse(m.inThesisAt) + 1000 ? "stale" : "ok";
}

export const MATERIAL_STATE_LABEL: Record<MaterialState, string> = {
  ok: "Aggiornato nella tesi",
  stale: "Da aggiornare nella tesi",
  unknown: "Non ancora controllato",
  error: "Non leggibile",
};

const MIME_KIND: Array<[RegExp, MaterialKind]> = [
  [/^application\/vnd\.google-apps\.spreadsheet$/, "sheet"],
  [/spreadsheetml|ms-excel|opendocument\.spreadsheet/, "xlsx"],
  [/^text\/(csv|tab-separated-values)$/, "csv"],
  [/^image\//, "image"],
];
export function kindOf(mimeType: string | undefined, name: string): MaterialKind {
  for (const [re, k] of MIME_KIND) if (mimeType && re.test(mimeType)) return k;
  if (/\.(xlsx|xlsm|xls|ods)$/i.test(name)) return "xlsx";
  if (/\.(csv|tsv)$/i.test(name)) return "csv";
  if (/\.(png|jpe?g|svg|gif|webp)$/i.test(name)) return "image";
  return "other";
}
export const isMaterialFile = (name: string) => kindOf(undefined, name) !== "other";

/** CSV/TSV con virgolette, separatore indovinato (virgola, punto e virgola o tab). */
export function parseCsv(text: string, maxRows = Infinity): string[][] {
  const first = text.slice(0, 2000).split(/\r?\n/)[0] ?? "";
  const counts: Array<[string, number]> = [[",", 0], [";", 0], ["\t", 0]].map(([s]) => [s as string, first.split(s as string).length - 1]);
  const sep = counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts[0][0] : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      rows.push(row); row = [];
      if (rows.length >= maxRows) return rows;
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Anteprima compatta di una tabella: righe vuote tolte, celle accorciate, dentro i limiti del db. */
export function makePreview(rows: string[][], maxRows = 12, maxCols = 8, maxCell = 40): NonNullable<Material["preview"]> {
  const clean = rows.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
  const totalCols = clean.reduce((a, r) => Math.max(a, r.length), 0);
  const cut = (s: unknown) => { const v = String(s ?? "").trim(); return v.length > maxCell ? v.slice(0, maxCell - 1) + "…" : v; };
  return { rows: clean.slice(0, maxRows).map((r) => r.slice(0, maxCols).map(cut)), totalRows: clean.length, totalCols };
}

/** Riepilogo per capitolo: quanti materiali e quanti da aggiornare. */
export function staleByChapter(list: Array<Pick<Material, "chapterId" | "modifiedTime" | "inThesisAt" | "error">>): Map<string | null, { total: number; stale: number }> {
  const out = new Map<string | null, { total: number; stale: number }>();
  for (const m of list) {
    const cur = out.get(m.chapterId) ?? { total: 0, stale: 0 };
    cur.total++;
    if (materialState(m) === "stale") cur.stale++;
    out.set(m.chapterId, cur);
  }
  return out;
}
