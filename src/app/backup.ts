/**
 * Backup: un file JSON NUOVO nella cartella del progetto su Drive (mai sovrascritto), oppure
 * scaricato sul computer; ripristino da file dopo una conferma nella pagina.
 */
import { app } from "./state";
import { makeBackup, backupFileName, parseBackup, type Backup, type BackupDoc } from "../core/backup";
import { SCHEMA_VERSION } from "../data/schema";
import { createJsonFile } from "../sources/drive";
import { cap } from "../runtime/caps";

export const APP_VERSION = "0.7.0";

export async function collectBackup(): Promise<Backup> {
  const root = app.p.root + "/";
  const rel = (p: string) => p.slice(root.length);
  const docs: BackupDoc[] = [];
  const one = async (path: string) => { const d = await app.store.get(path); if (d) docs.push({ path: rel(path), data: d }); };
  await Promise.all([app.p.project, app.p.settings, app.p.activity, app.p.sync, app.p.suggestion, app.p.start, app.p.project + "/meta/review", app.p.project + "/meta/share", app.p.project + "/meta/defense"].map(one));
  for (const col of [app.p.chapters, app.p.tasks, app.p.materials, app.p.sources, app.p.project + "/aiLog", app.p.project + "/history", app.p.project + "/snapshots", app.p.project + "/findings", app.p.project + "/reviews", app.p.project + "/claims", app.p.project + "/meetings", app.p.project + "/glossary", app.p.project + "/formulas", app.p.project + "/defenseQ"]) {
    for (const d of await app.store.list(col)) docs.push({ path: rel(`${col}/${d.id}`), data: d.data });
  }
  return makeBackup(docs, { schemaVersion: SCHEMA_VERSION, appVersion: APP_VERSION, now: new Date() });
}

export async function backupToDrive(): Promise<string> {
  const folder = app.data.project?.driveFolderId;
  if (!folder) throw new Error("Nessuna cartella del progetto su Drive: sceglila in Impostazioni.");
  const b = await collectBackup();
  const name = backupFileName(new Date());
  await createJsonFile(name, folder, JSON.stringify(b, null, 1));
  await app.saveSync({ lastBackupAt: new Date().toISOString(), lastBackupName: name });
  await app.pushActivity([{ kind: "backup", title: "Backup su Google Drive", detail: name, at: Date.now() }]);
  return name;
}

/** Salva il backup sul computer (capability downloads). Restituisce false se l'utente rinuncia. */
export async function backupDownload(): Promise<boolean> {
  const dl = await cap("downloads");
  if (!dl) throw new Error("Il download dei file non è disponibile in questa vista.");
  const b = await collectBackup();
  try {
    await dl.save({ filename: backupFileName(new Date()), data: new Blob([JSON.stringify(b, null, 1)], { type: "application/json" }) });
    return true;
  } catch (e) {
    const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
    if (code === "dismissed" || code === "cancelled" || code === "declined") return false;
    throw new Error("Download non riuscito" + (code ? ` (${code})` : "") + ".");
  }
}

export function readBackupFile(text: string): Backup {
  return parseBackup(text, SCHEMA_VERSION);
}

/**
 * Ripristino: sostituisce progetto, capitoli, attività e storico con quelli del backup.
 * Le attività e i capitoli che non sono nel backup vengono eliminati, così il risultato è identico.
 */
export async function restoreBackup(b: Backup): Promise<void> {
  const root = app.p.root + "/";
  const keep = new Set(b.docs.map((d) => d.path));
  for (const col of [app.p.chapters, app.p.tasks, app.p.materials, app.p.sources, app.p.project + "/findings", app.p.project + "/meetings", app.p.project + "/glossary", app.p.project + "/formulas", app.p.project + "/defenseQ"]) {
    for (const d of await app.store.list(col)) {
      const rel = `${col}/${d.id}`.slice(root.length);
      if (!keep.has(rel)) await app.store.delete(`${col}/${d.id}`);
    }
  }
  for (const d of b.docs) await app.store.set(root + d.path, d.data);
}
