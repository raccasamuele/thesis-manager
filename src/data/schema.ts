/**
 * Modello dei dati (PLAN §5). Ogni documento porta `schemaVersion`; le migrazioni in migrations.ts
 * portano un documento vecchio alla versione corrente quando viene letto.
 */
import type { ChapterStatus } from "../core/progress";

export const SCHEMA_VERSION = 1;

export type SourceKind = "gdoc" | "docx-drive" | "local" | "manual";

export interface SourceConfig {
  kind: SourceKind;
  /** Google Drive: file del documento della tesi. */
  fileId?: string;
  fileName?: string;
  mimeType?: string;
  /** Cartella locale scelta dall'utente (app desktop) e file .docx al suo interno. */
  localDir?: string;
  localFile?: string;
}

export interface Milestone {
  id: string;
  label: string;
  date: string; // YYYY-MM-DD
}

export interface Project {
  schemaVersion: number;
  title: string;
  course: string;
  university: string;
  supervisor: string;
  cosupervisor: string;
  startDate: string | null;
  deadline: string | null;
  milestones: Milestone[];
  targetWords: number | null;
  source: SourceConfig | null;
  /** Cartella del progetto su Drive (backup, file creati dall'app). */
  driveFolderId: string | null;
  driveFolderName: string | null;
  setupDone: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Objective {
  id: string;
  text: string;
  done: boolean;
}

export interface ChapterComment {
  id: string;
  author: string;
  text: string;
  quote?: string;
  sectionKey: string | null;
  sectionTitle?: string;
  date?: string;
  resolved?: boolean;
}

export interface Chapter {
  schemaVersion: number;
  /** Chiave della sezione nel documento (slug del titolo). */
  key: string;
  title: string;
  order: number;
  status: ChapterStatus;
  words: number;
  targetWords: number | null;
  objectives: Objective[];
  notes: string;
  supervisorReviewed: boolean;
  /** Sottosezioni con le loro parole, per la vista Tesi. */
  sections: Array<{ key: string; title: string; level: number; words: number }>;
  comments: ChapterComment[];
  /** Il capitolo non compare più nel documento all'ultima lettura. */
  missing: boolean;
  /** Impronta del testo salvato in project/chapterText/<id> (si riscrive solo se cambia). */
  textHash?: string;
  updatedAt: string;
}

export type TaskStatus = "todo" | "doing" | "waiting" | "done";
export type Priority = 0 | 1 | 2 | 3;

export interface Task {
  schemaVersion: number;
  title: string;
  priority: Priority;
  estimateMin: number | null;
  due: string | null;
  status: TaskStatus;
  chapterId: string | null;
  notes: string;
  order: number;
  createdAt: string;
  doneAt: string | null;
}

/** Impronte compatte: tre array paralleli per stare ben sotto i 256 KiB. */
export interface Snapshot {
  schemaVersion: number;
  modifiedTime: string | null;
  h: string[];
  s: Array<string | null>;
  w: number[];
  at: string;
}

export interface HistoryYear {
  schemaVersion: number;
  year: number;
  /** giorno → parole totali e per capitolo (chiave del capitolo). */
  days: Record<string, { total: number; byChapter: Record<string, number>; base?: number }>;
}

export interface ActivityItem {
  kind: "edit" | "comment" | "sync" | "backup" | "error" | "material" | "source" | "review";
  title: string;
  detail: string;
  delta?: number;
  at: number;
}

export interface Activity {
  schemaVersion: number;
  items: ActivityItem[];
}

export interface SyncState {
  schemaVersion: number;
  lastSyncAt: string | null;
  lastModifiedTime: string | null;
  lastBackupAt: string | null;
  lastBackupName: string | null;
  lastError: string | null;
}

export interface Suggestion {
  schemaVersion: number;
  items: Array<{ title: string; why: string }>;
  at: number;
  inputHash: string;
}

export interface Settings {
  schemaVersion: number;
  autoBackup: boolean;
  dailyGoalWords: number | null;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newProject(): Project {
  const t = nowIso();
  return {
    schemaVersion: SCHEMA_VERSION,
    title: "",
    course: "",
    university: "",
    supervisor: "",
    cosupervisor: "",
    startDate: null,
    deadline: null,
    milestones: [],
    targetWords: null,
    source: null,
    driveFolderId: null,
    driveFolderName: null,
    setupDone: false,
    createdAt: t,
    updatedAt: t,
  };
}

export function newTask(partial: Partial<Task> = {}): Task {
  return {
    schemaVersion: SCHEMA_VERSION,
    title: "",
    priority: 0,
    estimateMin: null,
    due: null,
    status: "todo",
    chapterId: null,
    notes: "",
    order: Date.now(),
    createdAt: nowIso(),
    doneAt: null,
    ...partial,
  };
}

export const defaultSettings = (): Settings => ({ schemaVersion: SCHEMA_VERSION, autoBackup: true, dailyGoalWords: null });
