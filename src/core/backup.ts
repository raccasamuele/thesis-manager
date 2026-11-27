/**
 * Formato del backup (JSON leggibile): tutto ciò che sta nell'area privata dell'utente, con
 * versione dello schema. Il ripristino controlla forma e versione prima di scrivere qualcosa.
 */
export const BACKUP_FORMAT = "thesis-manager-backup";

export interface BackupDoc {
  /** Percorso relativo alla radice dell'utente, per esempio "project/tasks/abc". */
  path: string;
  data: Record<string, unknown>;
}

export interface Backup {
  format: typeof BACKUP_FORMAT;
  formatVersion: 1;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  docs: BackupDoc[];
}

export function makeBackup(docs: BackupDoc[], meta: { schemaVersion: number; appVersion: string; now: Date }): Backup {
  return { format: BACKUP_FORMAT, formatVersion: 1, schemaVersion: meta.schemaVersion, appVersion: meta.appVersion, exportedAt: meta.now.toISOString(), docs };
}

export function backupFileName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `thesis-manager-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

/** Percorsi ammessi nel ripristino: solo quelli che l'app stessa scrive. */
const ALLOWED = [
  /^project$/,
  /^settings$/,
  /^project\/chapters\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/tasks\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/materials\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/sources\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/aiLog\/\d{4}-\d{2}$/,
  /^project\/snapshots\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/history\/\d{4}$/,
  /^project\/findings\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/reviews\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/claims\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/(meetings|glossary|formulas|defenseQ)\/[A-Za-z0-9_\-.~:@+]+$/,
  /^project\/meta\/(activity|sync|suggestion|start|review|share|defense)$/,
];

export class BackupError extends Error {}

/** Controlla un backup letto da file. Lancia BackupError con un messaggio in italiano. */
export function parseBackup(text: string, currentSchema: number): Backup {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new BackupError("Il file non è un JSON valido.");
  }
  const b = obj as Partial<Backup>;
  if (!b || b.format !== BACKUP_FORMAT) throw new BackupError("Il file non è un backup di Thesis Manager.");
  if (typeof b.schemaVersion !== "number" || b.schemaVersion > currentSchema) throw new BackupError("Il backup viene da una versione più recente dell'app: aggiorna l'app prima di ripristinarlo.");
  if (!Array.isArray(b.docs)) throw new BackupError("Il backup non contiene dati.");
  for (const d of b.docs) {
    if (!d || typeof d.path !== "string" || !ALLOWED.some((re) => re.test(d.path)) || !d.data || typeof d.data !== "object" || Array.isArray(d.data)) {
      throw new BackupError("Il backup contiene una voce non riconosciuta: " + String((d as BackupDoc | undefined)?.path ?? "?").slice(0, 80));
    }
  }
  return b as Backup;
}

/** Riepilogo leggibile prima di confermare il ripristino. */
export function backupSummary(b: Backup): { chapters: number; tasks: number; materials: number; hasProject: boolean; exportedAt: string } {
  return {
    materials: b.docs.filter((d) => d.path.startsWith("project/materials/")).length,
    chapters: b.docs.filter((d) => d.path.startsWith("project/chapters/")).length,
    tasks: b.docs.filter((d) => d.path.startsWith("project/tasks/")).length,
    hasProject: b.docs.some((d) => d.path === "project"),
    exportedAt: b.exportedAt,
  };
}
