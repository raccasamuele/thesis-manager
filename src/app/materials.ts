/**
 * Lettura dei materiali (fogli, CSV, grafici) da Drive o dal computer. Solo lettura: l'app non
 * modifica mai questi file. A ogni sincronizzazione si controlla la data di modifica.
 */
import { app } from "./state";
import { cap } from "../runtime/caps";
import { fileMeta, downloadBytes, downloadText } from "../sources/drive";
import { readWorkbook } from "../sources/libs";
import { parseCsv, makePreview, materialState, type Material } from "../core/materials";
import type { Doc } from "../data/store";

async function fs() {
  const d = await cap("desktop");
  if (!d?.fs) throw new Error("I file del computer si leggono solo dall'app desktop.");
  return d.fs;
}

async function modifiedOf(m: Material): Promise<string | null> {
  if (m.source.fileId) return (await fileMeta(m.source.fileId))?.modifiedTime ?? null;
  if (m.source.localPath) return new Date((await (await fs()).stat(m.source.localPath)).mtimeMs).toISOString();
  return null;
}

async function bytesOf(m: Material): Promise<Uint8Array> {
  if (m.source.fileId) return downloadBytes(m.source.fileId);
  if (m.source.localPath) return (await fs()).readFile(m.source.localPath);
  throw new Error("File non indicato.");
}

async function previewOf(m: Material): Promise<Material["preview"]> {
  if (m.kind === "sheet" && m.source.fileId) return makePreview(parseCsv(await downloadText(m.source.fileId, "text/csv"), 200));
  if (m.kind === "csv") {
    const text = m.source.fileId ? await downloadText(m.source.fileId) : await (await fs()).readFile(m.source.localPath!, "utf8");
    return makePreview(parseCsv(text, 200));
  }
  if (m.kind === "xlsx") {
    const wb = await readWorkbook(await bytesOf(m));
    return { ...makePreview(wb.rows), sheet: wb.sheets > 1 ? `${wb.sheet} (primo di ${wb.sheets} fogli)` : wb.sheet };
  }
  return null;
}

/** Rilegge data di modifica e anteprima. Restituisce il materiale aggiornato (non lo salva). */
export async function readMaterial(m: Material): Promise<Material> {
  const now = new Date().toISOString();
  try {
    const modifiedTime = await modifiedOf(m);
    const preview = await previewOf(m).catch(() => m.preview);
    return { ...m, modifiedTime, preview, checkedAt: now, error: null };
  } catch (e) {
    return { ...m, checkedAt: now, error: (e as Error).message };
  }
}

/** Immagine del grafico, solo per mostrarla (non viene salvata nel database). */
export async function materialImageUrl(m: Material): Promise<string> {
  const bytes = await bytesOf(m);
  const type = m.source.mimeType || (/\.svg$/i.test(m.source.fileName) ? "image/svg+xml" : /\.png$/i.test(m.source.fileName) ? "image/png" : "image/jpeg");
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
}

/**
 * Controllo leggero a ogni sincronizzazione: solo la data di modifica; l'anteprima si rilegge
 * quando il file è cambiato. Restituisce i materiali diventati «da aggiornare».
 */
export async function refreshMaterials(limit = 40): Promise<Array<Doc<Material>>> {
  const became: Array<Doc<Material>> = [];
  const local = !!(await cap("desktop"))?.fs;
  for (const doc of app.data.materials.slice(0, limit)) {
    const m = doc.data;
    if (m.source.localPath && !local) continue;
    try {
      const mod = await modifiedOf(m);
      if (mod === m.modifiedTime && !m.error) continue;
      const before = materialState(m);
      const next = mod !== m.modifiedTime ? await readMaterial(m) : { ...m, modifiedTime: mod, error: null, checkedAt: new Date().toISOString() };
      await app.saveMaterial(doc.id, next);
      if (before !== "stale" && materialState(next) === "stale") became.push({ id: doc.id, data: next });
    } catch (e) {
      if (!m.error) await app.saveMaterial(doc.id, { ...m, error: (e as Error).message, checkedAt: new Date().toISOString() });
    }
  }
  return became;
}
