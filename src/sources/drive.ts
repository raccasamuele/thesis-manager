/**
 * Chiamate al connettore Google Drive (PLAN §4). Solo lettura, più `create_file` per i file NUOVI
 * creati dall'app su azione esplicita (cartella del progetto, backup). Nessun file esistente viene
 * mai modificato: il connettore non è nemmeno dichiarato con strumenti di modifica.
 */
import { cap, explainMcp } from "../runtime/caps";
import { resultText, resultBase64, b64ToBytes, filesOf, fileOf, type DriveFile } from "../runtime/mcpResult";

export const DRIVE = "Google Drive";
export const MIME = {
  gdoc: "application/vnd.google-apps.document",
  folder: "application/vnd.google-apps.folder",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export class DriveError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

type CallResult = Parameters<typeof resultText>[0];

export async function driveCall(tool: string, input: Record<string, unknown>): Promise<CallResult> {
  const mcp = await cap("mcp");
  if (!mcp) throw new DriveError("not_granted", "I connettori non sono disponibili in questa vista.");
  try {
    return (await mcp.callTool(DRIVE, tool, input)) as CallResult;
  } catch (e) {
    const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "error";
    throw new DriveError(code, explainMcp(e, DRIVE));
  }
}

/** Virgolette per le query di Drive. */
export const q = (s: string) => "'" + s.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";

export async function searchFiles(opts: { name?: string; mimeTypes?: string[]; parentId?: string; pageSize?: number }): Promise<DriveFile[]> {
  const parts = ["trashed = false"];
  if (opts.name) parts.push(`title contains ${q(opts.name)}`);
  if (opts.mimeTypes?.length) parts.push("(" + opts.mimeTypes.map((m) => `mimeType = ${q(m)}`).join(" or ") + ")");
  if (opts.parentId) parts.push(`${q(opts.parentId)} in parents`);
  const r = await driveCall("search_files", { query: parts.join(" and "), pageSize: opts.pageSize ?? 20, excludeContentSnippets: true });
  return filesOf(r);
}

export async function fileMeta(fileId: string): Promise<DriveFile | null> {
  const r = await driveCall("get_file_metadata", { fileId, excludeContentSnippets: true });
  return fileOf(r);
}

export async function readContent(fileId: string, includeComments = false): Promise<string> {
  return resultText(await driveCall("read_file_content", { fileId, includeComments }));
}

export async function downloadBytes(fileId: string, exportMimeType?: string): Promise<Uint8Array> {
  const r = await driveCall("download_file_content", exportMimeType ? { fileId, exportMimeType } : { fileId });
  const b64 = resultBase64(r);
  if (!b64) throw new DriveError("no_data", "Drive non ha restituito il contenuto del file.");
  return b64ToBytes(b64);
}

export async function downloadText(fileId: string, exportMimeType?: string): Promise<string> {
  const r = await driveCall("download_file_content", exportMimeType ? { fileId, exportMimeType } : { fileId });
  const b64 = resultBase64(r);
  return b64 ? new TextDecoder().decode(b64ToBytes(b64)) : resultText(r);
}

/** Crea una cartella NUOVA. Da chiamare solo dopo una conferma esplicita dell'utente. */
export async function createFolder(title: string, parentId?: string): Promise<DriveFile> {
  const r = await driveCall("create_file", { title, contentMimeType: MIME.folder, ...(parentId ? { parentId } : {}) });
  const f = fileOf(r);
  if (!f) throw new DriveError("no_data", "Drive non ha confermato la creazione della cartella.");
  return f;
}

/** Crea un file JSON NUOVO (mai convertito in formato Google). */
export async function createJsonFile(title: string, parentId: string, text: string): Promise<DriveFile> {
  const r = await driveCall("create_file", { title, parentId, textContent: text, contentMimeType: "application/json", disableConversionToGoogleType: true });
  const f = fileOf(r);
  if (!f) throw new DriveError("no_data", "Drive non ha confermato la creazione del file.");
  return f;
}

/** Crea un file di testo NUOVO (BibTeX, RIS, CSV), senza conversione in formato Google. */
export async function createTextFile(title: string, parentId: string | null, text: string, mime = "text/plain"): Promise<DriveFile> {
  const r = await driveCall("create_file", { title, ...(parentId ? { parentId } : {}), textContent: text, contentMimeType: mime, disableConversionToGoogleType: true });
  const f = fileOf(r);
  if (!f) throw new DriveError("no_data", "Drive non ha confermato la creazione del file.");
  return f;
}

/** Crea un Google Doc NUOVO da Markdown (intestazioni vere). Su azione esplicita dell'utente. */
export async function createDocFromMarkdown(title: string, parentId: string | null, markdown: string): Promise<DriveFile> {
  const r = await driveCall("create_file", { title, ...(parentId ? { parentId } : {}), textContent: markdown, contentMimeType: "text/markdown" });
  const f = fileOf(r);
  if (!f) throw new DriveError("no_data", "Drive non ha confermato la creazione del documento.");
  return f;
}
