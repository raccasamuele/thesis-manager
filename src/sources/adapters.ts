/**
 * Adattatori della sorgente della tesi, con la stessa interfaccia (PLAN §5):
 *  A. Google Drive: Google Doc (export Markdown + commenti) o .docx;
 *  B. cartella locale (desktop.fs, solo app desktop);
 *  C. caricamento manuale di un file.
 * Tutti leggono e basta: nessun adattatore scrive nel documento.
 */
import type { SourceDoc } from "../core/doc";
import type { SourceConfig } from "../data/schema";
import { markdownToBlocks } from "../core/markdown";
import { parseDocx } from "../core/docx";
import { parseGdocComments } from "../core/gdocComments";
import { cap } from "../runtime/caps";
import { browserDocxDeps } from "./libs";
import { fileMeta, readContent, downloadText, downloadBytes, MIME } from "./drive";

export interface ReadResult {
  doc: SourceDoc;
  modifiedTime: string | null;
  /** Estratto grezzo utile alla Diagnostica (per esempio il formato dei commenti). */
  note?: string;
}

export interface SourceAdapter {
  label: string;
  /** Data dell'ultima modifica, senza leggere il contenuto (per evitare letture inutili). */
  modifiedTime(): Promise<string | null>;
  read(): Promise<ReadResult>;
}

export class SourceUnavailable extends Error {}

/** Documento in Markdown o testo semplice (file caricati o in una cartella). */
export function docFromText(text: string, name: string): SourceDoc {
  if (/\.(md|markdown)$/i.test(name) || /^#{1,6}\s/m.test(text)) return { blocks: markdownToBlocks(text), comments: [] };
  // testo semplice: paragrafi separati da righe vuote, nessuna intestazione riconoscibile
  return { blocks: text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => ({ kind: "para" as const, text: p })), comments: [] };
}

async function docFromBytes(bytes: Uint8Array, name: string): Promise<SourceDoc> {
  if (/\.docx$/i.test(name)) return parseDocx(bytes, await browserDocxDeps());
  return docFromText(new TextDecoder().decode(bytes), name);
}

export function adapterFor(src: SourceConfig, manualFile?: File | null): SourceAdapter {
  switch (src.kind) {
    case "gdoc":
      return {
        label: src.fileName || "Google Doc",
        modifiedTime: async () => (await fileMeta(need(src.fileId)))?.modifiedTime ?? null,
        read: async () => {
          const id = need(src.fileId);
          const [meta, md, withComments] = await Promise.all([
            fileMeta(id),
            downloadText(id, "text/markdown"),
            readContent(id, true).catch(() => ""),
          ]);
          const doc: SourceDoc = { blocks: markdownToBlocks(md), comments: parseGdocComments(withComments) };
          const i = withComments.search(/comment/i);
          return { doc, modifiedTime: meta?.modifiedTime ?? null, note: i >= 0 ? withComments.slice(Math.max(0, i - 80), i + 400) : undefined };
        },
      };
    case "docx-drive":
      return {
        label: src.fileName || "File Word su Drive",
        modifiedTime: async () => (await fileMeta(need(src.fileId)))?.modifiedTime ?? null,
        read: async () => {
          const id = need(src.fileId);
          const meta = await fileMeta(id);
          const bytes = await downloadBytes(id);
          return { doc: await docFromBytes(bytes, src.fileName || "tesi.docx"), modifiedTime: meta?.modifiedTime ?? null };
        },
      };
    case "local": {
      const path = () => joinPath(need(src.localDir), need(src.localFile));
      const fs = async () => {
        const d = await cap("desktop");
        if (!d?.fs) throw new SourceUnavailable("La cartella sul computer si legge solo dall'app desktop di Thesis Manager.");
        return d.fs;
      };
      return {
        label: src.localFile || "File locale",
        modifiedTime: async () => new Date((await (await fs()).stat(path())).mtimeMs).toISOString(),
        read: async () => {
          const f = await fs();
          const p = path();
          const [st, bytes] = await Promise.all([f.stat(p), f.readFile(p)]);
          return { doc: await docFromBytes(bytes, p), modifiedTime: new Date(st.mtimeMs).toISOString() };
        },
      };
    }
    case "manual":
      return {
        label: src.fileName || "File caricato",
        modifiedTime: async () => (manualFile ? new Date(manualFile.lastModified).toISOString() : null),
        read: async () => {
          if (!manualFile) throw new SourceUnavailable("Scegli il file della tesi da caricare.");
          const bytes = new Uint8Array(await manualFile.arrayBuffer());
          return { doc: await docFromBytes(bytes, manualFile.name), modifiedTime: new Date(manualFile.lastModified).toISOString() };
        },
      };
  }
}

function need(v: string | undefined): string {
  if (!v) throw new SourceUnavailable("La sorgente della tesi non è configurata: sceglila in Impostazioni.");
  return v;
}

export function joinPath(dir: string, file: string): string {
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
  return dir.replace(/[\\/]+$/, "") + sep + file;
}

export const SOURCE_LABEL: Record<SourceConfig["kind"], string> = {
  gdoc: "Google Doc",
  "docx-drive": "File Word su Google Drive",
  local: "Cartella sul computer",
  manual: "File caricato a mano",
};

export const ACCEPT = ".docx,.md,.markdown,.txt";
export const isThesisFile = (name: string) => /\.(docx|md|markdown|txt)$/i.test(name) && !name.startsWith("~$");
export { MIME };
