/**
 * Sincronizzazione: legge la sorgente (solo se è cambiata), aggiorna capitoli, impronte, storico e
 * attività, poi fa il backup su Drive se è attivo. Una sola sincronizzazione alla volta.
 */
import { app } from "./state";
import { adapterFor, SourceUnavailable } from "../sources/adapters";
import { applyRead } from "../core/sync";
import { needsRead } from "../core/fingerprint";
import { withDay, totalAt, mergeYears } from "../core/history";
import { SCHEMA_VERSION, nowIso, type Snapshot, type HistoryYear } from "../data/schema";
import { migrate } from "../data/migrations";
import { backupToDrive } from "./backup";
import { refreshMaterials } from "./materials";

/** Controlla grafici e tabelle collegati; restituisce una frase da aggiungere all'esito. */
async function checkMaterials(): Promise<string> {
  if (!app.data.materials.length) return "";
  const became = await refreshMaterials().catch(() => []);
  if (!became.length) return "";
  const live = app.data.chapters.filter((c) => !c.data.missing);
  await app.pushActivity(became.map((m) => {
    const i = live.findIndex((c) => c.id === m.data.chapterId);
    return { kind: "material" as const, title: `«${m.data.title}» è cambiato`, detail: i >= 0 ? `Aggiorna ${m.data.role === "grafico" ? "il grafico" : "la tabella"} nel capitolo ${i + 1}` : "Aggiorna la versione nella tesi", at: Date.now() };
  }));
  return ` ${became.length === 1 ? "1 grafico o tabella da aggiornare" : `${became.length} grafici o tabelle da aggiornare`} nella tesi.`;
}

export type SyncPhase = "idle" | "checking" | "reading" | "saving" | "backup";
export interface SyncStatus {
  phase: SyncPhase;
  message: string | null;
  /** Estratto dei commenti dell'ultima lettura di un Google Doc, per la Diagnostica. */
  note?: string;
  lastStats?: { chapters: number; words: number; comments: number; added: number; removed: number; first: boolean } | null;
}

export const syncStatus: SyncStatus = { phase: "idle", message: null, lastStats: null };
const listeners = new Set<() => void>();
export const onSyncStatus = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
const set = (p: Partial<SyncStatus>) => { Object.assign(syncStatus, p); listeners.forEach((l) => l()); };

/** File scelto a mano (sorgente C): resta solo in memoria per la sessione. */
let manualFile: File | null = null;
export const setManualFile = (f: File | null) => { manualFile = f; };
export const getManualFile = () => manualFile;

let running: Promise<string> | null = null;

/** Restituisce un messaggio breve sull'esito. `force` rilegge anche se il file non è cambiato. */
export function runSync(force = false): Promise<string> {
  if (!running) running = doSync(force).finally(() => { running = null; });
  return running;
}

async function doSync(force: boolean): Promise<string> {
  const project = app.data.project;
  const src = project?.source;
  if (!project || !src) throw new SourceUnavailable("Scegli prima la sorgente della tesi.");
  const adapter = adapterFor(src, manualFile);
  try {
    set({ phase: "checking", message: null });
    const modified = await adapter.modifiedTime();
    if (!force && !needsRead(app.data.sync.lastModifiedTime, modified) && app.data.chapters.length) {
      await app.saveSync({ lastSyncAt: nowIso(), lastError: null });
      const extra = await checkMaterials();
      set({ phase: "idle" });
      return "Nessuna modifica dall'ultima lettura." + extra;
    }
    set({ phase: "reading" });
    const read = await adapter.read();
    set({ phase: "saving", note: read.note });

    const fileKey = src.fileId ?? src.localFile ?? src.fileName ?? "tesi";
    const prevSnap = await app.store.get(app.p.snapshot(fileKey));
    const now = new Date();
    const out = applyRead({
      doc: read.doc,
      prevChapters: app.data.chapters,
      prevSnapshot: prevSnap ? migrate<Snapshot>("snapshot", prevSnap, { schemaVersion: SCHEMA_VERSION, modifiedTime: null, h: [], s: [], w: [], at: "" }) : null,
      modifiedTime: read.modifiedTime,
      now,
    });
    if (!out.chapters.length && read.doc.blocks.length) {
      throw new SourceUnavailable("Nel documento non ho trovato intestazioni: usa gli stili «Titolo 1» / «Heading 1» per i capitoli.");
    }

    // capitoli: si scrive solo ciò che è cambiato
    const prevById = new Map(app.data.chapters.map((c) => [c.id, JSON.stringify({ ...c.data, updatedAt: "" })]));
    const prevText = new Map(app.data.chapters.map((c) => [c.id, c.data.textHash]));
    const writes: Array<Promise<void>> = [];
    for (const c of out.chapters) {
      if (prevById.get(c.id) === JSON.stringify({ ...c.data, updatedAt: "" })) continue;
      const existing = app.data.chapters.find((x) => x.id === c.id);
      if (existing) existing.data = c.data; else app.data.chapters.push({ id: c.id, data: c.data });
      writes.push(app.store.set(app.p.chapter(c.id), c.data));
    }
    for (const [id, t] of out.texts) {
      if (force || prevText.get(id) !== t.hash) writes.push(app.store.set(app.p.chapterText(id), { schemaVersion: SCHEMA_VERSION, ...t, at: now.toISOString() }));
    }
    app.data.chapters.sort((a, b) => Number(a.data.missing) - Number(b.data.missing) || a.data.order - b.data.order);
    writes.push(app.store.set(app.p.snapshot(fileKey), out.snapshot));

    const y = now.getFullYear();
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    const prevTotal = totalAt(mergeYears(Object.values(app.data.history)), yesterday);
    const hist: HistoryYear = { schemaVersion: SCHEMA_VERSION, year: y, days: withDay(app.data.history[y]?.days, now, out.historyDay, prevTotal) };
    app.data.history[y] = hist;
    writes.push(app.store.set(app.p.history(y), hist));
    await Promise.all(writes);

    const s = out.stats;
    const summary = s.first
      ? `Prima lettura: ${s.chapters} capitoli, ${s.words.toLocaleString("it-IT")} parole.`
      : s.added || s.removed ? `${Math.max(s.added, s.removed)} paragrafi cambiati.` : "Letto di nuovo: nessun paragrafo cambiato.";
    await app.pushActivity(out.activity.length ? out.activity : [{ kind: "sync", title: "Sincronizzazione", detail: summary, at: now.getTime() }]);
    await app.saveSync({ lastSyncAt: nowIso(), lastModifiedTime: read.modifiedTime, lastError: null });
    set({ lastStats: s });

    let msg = summary + (await checkMaterials());
    if (app.data.settings.autoBackup && project.driveFolderId && (s.first || s.added || s.removed)) {
      set({ phase: "backup" });
      try {
        await backupToDrive();
        msg += " Backup salvato su Drive.";
      } catch (e) {
        msg += " Backup non riuscito: " + (e instanceof Error ? e.message : String(e));
      }
    }
    set({ phase: "idle", message: msg });
    return msg;
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    set({ phase: "idle", message: m });
    await app.saveSync({ lastError: m }).catch(() => undefined);
    throw e;
  }
}
