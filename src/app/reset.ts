/**
 * Elimina la tesi dall'app: tutti i documenti dell'area privata dell'utente nel database.
 * Non tocca nessun file su Google Drive o sul computer (documento della tesi, fonti, backup).
 */
import { app } from "./state";

export async function deleteThesisData(onProgress?: (done: number, total: number) => void): Promise<number> {
  const p = app.p;
  const cols = ["chapters", "chapterText", "tasks", "materials", "sources", "sourcePages", "snapshots", "history", "aiLog", "findings", "reviews", "claims", "meetings", "glossary", "formulas", "defenseQ", "meta"].map((c) => `${p.project}/${c}`);
  const paths: string[] = [];
  for (const col of cols) for (const d of await app.store.list(col).catch(() => [])) paths.push(`${col}/${d.id}`);
  // lo stato condiviso con il relatore (solo il proprietario può cancellarlo; altrimenti non esiste)
  paths.push("shared/status");
  // il progetto per ultimo: finché esiste, l'app non torna alla procedura guidata a metà lavoro
  paths.push(p.settings, p.project);
  let done = 0;
  for (const path of paths) {
    await app.store.delete(path).catch(() => undefined);
    onProgress?.(++done, paths.length);
  }
  try { localStorage.removeItem("tm.thesis.text"); } catch { /* facoltativo */ }
  return paths.length;
}
