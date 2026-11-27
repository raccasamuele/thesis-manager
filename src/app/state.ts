/**
 * Stato dell'app: legge il database con un ascolto per documento o collezione e avvisa la UI.
 * Le scritture passano da qui (mai dal rendering o dagli ascolti), una alla volta per documento.
 */
import { cap } from "../runtime/caps";
import { Store, memoryStore, StoreError, type Doc } from "../data/store";
import { paths, type Paths } from "../data/paths";
import { migrate } from "../data/migrations";
import type { Material } from "../core/materials";
import type { Source } from "../core/sources";
import type { StartProposal } from "../core/startPlan";
import {
  SCHEMA_VERSION, newProject, defaultSettings, nowIso,
  type Project, type Settings, type Chapter, type Task, type ActivityItem, type SyncState, type Suggestion, type HistoryYear,
} from "../data/schema";

export const emptySync = (): SyncState => ({ schemaVersion: SCHEMA_VERSION, lastSyncAt: null, lastModifiedTime: null, lastBackupAt: null, lastBackupName: null, lastError: null });

/** Percorso «Sto iniziando la tesi»: ciò che lo studente ha scritto e la proposta di Claude. */
export interface StartState {
  schemaVersion: number;
  topic: string;
  goal: string;
  constraints: string;
  docs: Array<{ name: string; chars: number }>;
  proposal: StartProposal | null;
  proposedAt: string | null;
  tasksCreatedAt: string | null;
  docCreatedAt: string | null;
}

export interface AppData {
  loading: boolean;
  /** Il database non ha risposto entro 10 s, o ha dato errore. */
  error: string | null;
  persistent: boolean;
  project: Project | null;
  settings: Settings;
  chapters: Array<Doc<Chapter>>;
  tasks: Array<Doc<Task>>;
  materials: Array<Doc<Material>>;
  sources: Array<Doc<Source>>;
  start: StartState | null;
  activity: ActivityItem[];
  sync: SyncState;
  suggestion: Suggestion | null;
  history: Record<number, HistoryYear>;
}

const chapterDefaults = (): Chapter => ({
  schemaVersion: SCHEMA_VERSION, key: "", title: "", order: 0, status: "todo", words: 0, targetWords: null, objectives: [], notes: "",
  supervisorReviewed: false, sections: [], comments: [], missing: false, updatedAt: nowIso(),
});
const taskDefaults = (): Task => ({
  schemaVersion: SCHEMA_VERSION, title: "", priority: 0, estimateMin: null, due: null, status: "todo", chapterId: null, notes: "", order: 0, createdAt: nowIso(), doneAt: null,
});

export const sourceDefaults = (): Source => ({
  schemaVersion: SCHEMA_VERSION, title: "", authors: [], year: null, venue: "", doi: null, url: null, type: "other", abstract: "", origin: "manual",
  openalexId: null, citedBy: null, oaUrl: null, file: null, pageCount: null, pageChunks: 0, pagesHash: null, emptyPages: [], transcribed: [], status: "toread",
  chapterIds: [], tags: [], notes: "", card: null, error: null, createdAt: nowIso(), updatedAt: nowIso(),
});

const materialDefaults = (): Material => ({
  schemaVersion: SCHEMA_VERSION, title: "", kind: "other", role: "tabella", chapterId: null, source: { fileName: "" }, note: "",
  modifiedTime: null, inThesisAt: null, preview: null, checkedAt: null, error: null, createdAt: nowIso(),
});

class App {
  store!: Store;
  p!: Paths;
  uid = "";
  data: AppData = {
    loading: true, error: null, persistent: false, project: null, settings: defaultSettings(), chapters: [], tasks: [], materials: [], sources: [], start: null, activity: [], sync: emptySync(), suggestion: null, history: {},
  };
  private listeners = new Set<() => void>();
  private unsubs: Array<() => void> = [];
  private pending = 0;
  private scheduled = false;

  async init(): Promise<void> {
    const [db, user] = await Promise.all([cap("db"), cap("user")]);
    let uid: string | null = null;
    if (db && user) uid = await user.id().catch(() => null);
    if (db && uid) {
      this.store = new Store(db);
      this.uid = uid;
      this.data.persistent = true;
    } else {
      this.store = memoryStore();
      this.uid = "anteprima";
      this.data.persistent = false;
    }
    this.p = paths(this.uid);
    this.subscribe();
  }

  private subscribe() {
    const p = this.p;
    const s = this.store;
    const firstLoads = new Set<string>();
    const done = (key: string, fromCache: boolean) => {
      if (fromCache || firstLoads.has(key)) return;
      firstLoads.add(key);
      if (--this.pending <= 0 && this.data.loading) { this.data.loading = false; }
    };
    const onErr = (e: StoreError) => { this.data.error = e.message; this.data.loading = false; this.emit(); };
    const onStale = () => { if (this.data.loading) { this.data.loading = false; this.data.error = new StoreError("timeout", "").message || "Il database non ha risposto entro 10 secondi."; this.emit(); } };
    const year = new Date().getFullYear();
    const docs: Array<[string, (d: Record<string, unknown> | undefined) => void]> = [
      [p.project, (d) => { this.data.project = d ? migrate("project", d, newProject()) : null; }],
      [p.settings, (d) => { this.data.settings = migrate("settings", d, defaultSettings()); }],
      [p.activity, (d) => { this.data.activity = Array.isArray(d?.items) ? (d!.items as ActivityItem[]) : []; }],
      [p.sync, (d) => { this.data.sync = migrate("sync", d, emptySync()); }],
      [p.suggestion, (d) => { this.data.suggestion = d ? (d as unknown as Suggestion) : null; }],
      [p.start, (d) => { this.data.start = d ? (d as unknown as StartState) : null; }],
      [p.history(year), (d) => { if (d) this.data.history[year] = d as unknown as HistoryYear; else delete this.data.history[year]; }],
      [p.history(year - 1), (d) => { if (d) this.data.history[year - 1] = d as unknown as HistoryYear; else delete this.data.history[year - 1]; }],
    ];
    this.pending = docs.length + 4;
    for (const [path, apply] of docs) {
      this.unsubs.push(s.watchDoc(path, (d, fc) => { apply(d); done(path, fc); this.emit(); }, onErr, onStale));
    }
    this.unsubs.push(s.watch(p.chapters, (list, fc) => {
      this.data.chapters = list.map((d) => ({ id: d.id, data: migrate("chapter", d.data, chapterDefaults()) })).sort((a, b) => Number(a.data.missing) - Number(b.data.missing) || a.data.order - b.data.order);
      done("chapters", fc); this.emit();
    }, onErr, onStale));
    this.unsubs.push(s.watch(p.materials, (list, fc) => {
      this.data.materials = list.map((d) => ({ id: d.id, data: migrate("material", d.data, materialDefaults()) })).sort((a, b) => a.data.createdAt.localeCompare(b.data.createdAt));
      done("materials", fc); this.emit();
    }, onErr, onStale));
    this.unsubs.push(s.watch(p.sources, (list, fc) => {
      this.data.sources = list.map((d) => ({ id: d.id, data: migrate("source", d.data, sourceDefaults()) })).sort((a, b) => b.data.createdAt.localeCompare(a.data.createdAt));
      done("sources", fc); this.emit();
    }, onErr, onStale));
    this.unsubs.push(s.watch(p.tasks, (list, fc) => {
      this.data.tasks = list.map((d) => ({ id: d.id, data: migrate("task", d.data, taskDefaults()) })).sort((a, b) => a.data.order - b.data.order);
      done("tasks", fc); this.emit();
    }, onErr, onStale));
  }

  on(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** Avvisa la UI una volta per fotogramma, anche se arrivano più aggiornamenti insieme. */
  emit() {
    if (this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => { this.scheduled = false; this.listeners.forEach((l) => l()); });
  }

  /* ----- scritture ----- */

  async saveProject(patch: Partial<Project>): Promise<void> {
    const cur = this.data.project ?? newProject();
    const next: Project = { ...cur, ...patch, schemaVersion: SCHEMA_VERSION, updatedAt: nowIso() };
    this.data.project = next;
    this.emit();
    await this.store.set(this.p.project, next);
  }

  async saveSettings(patch: Partial<Settings>): Promise<void> {
    const next = { ...this.data.settings, ...patch, schemaVersion: SCHEMA_VERSION };
    this.data.settings = next;
    this.emit();
    await this.store.set(this.p.settings, next);
  }

  async updateChapter(id: string, patch: Partial<Chapter>): Promise<void> {
    const c = this.data.chapters.find((x) => x.id === id);
    if (!c) return;
    c.data = { ...c.data, ...patch, updatedAt: nowIso() };
    this.emit();
    await this.store.set(this.p.chapter(id), c.data);
  }

  async saveTask(id: string | null, t: Task): Promise<string> {
    const tid = id ?? this.store.newId(this.p.tasks);
    const existing = this.data.tasks.find((x) => x.id === tid);
    if (existing) existing.data = t;
    else this.data.tasks.push({ id: tid, data: t });
    this.emit();
    await this.store.set(this.p.task(tid), t);
    return tid;
  }

  async deleteTask(id: string): Promise<void> {
    this.data.tasks = this.data.tasks.filter((x) => x.id !== id);
    this.emit();
    await this.store.delete(this.p.task(id));
  }

  async saveMaterial(id: string | null, m: Material): Promise<string> {
    const mid = id ?? this.store.newId(this.p.materials);
    const existing = this.data.materials.find((x) => x.id === mid);
    if (existing) existing.data = m;
    else this.data.materials.push({ id: mid, data: m });
    this.emit();
    await this.store.set(this.p.material(mid), m);
    return mid;
  }

  async deleteMaterial(id: string): Promise<void> {
    this.data.materials = this.data.materials.filter((x) => x.id !== id);
    this.emit();
    await this.store.delete(this.p.material(id));
  }

  async saveSource(id: string | null, src: Source): Promise<string> {
    const sid = id ?? this.store.newId(this.p.sources);
    const next = { ...src, updatedAt: nowIso() };
    const existing = this.data.sources.find((x) => x.id === sid);
    if (existing) existing.data = next;
    else this.data.sources.unshift({ id: sid, data: next });
    this.emit();
    await this.store.set(this.p.source(sid), next);
    return sid;
  }

  async deleteSource(id: string): Promise<void> {
    const s = this.data.sources.find((x) => x.id === id);
    this.data.sources = this.data.sources.filter((x) => x.id !== id);
    this.emit();
    for (let n = 0; n < (s?.data.pageChunks ?? 0); n++) await this.store.delete(this.p.sourcePages(id, n));
    await this.store.delete(this.p.source(id));
  }

  async saveStart(patch: Partial<StartState>): Promise<void> {
    const cur: StartState = this.data.start ?? { schemaVersion: SCHEMA_VERSION, topic: "", goal: "", constraints: "", docs: [], proposal: null, proposedAt: null, tasksCreatedAt: null, docCreatedAt: null };
    const next = { ...cur, ...patch, schemaVersion: SCHEMA_VERSION };
    this.data.start = next;
    this.emit();
    await this.store.set(this.p.start, next);
  }

  async pushActivity(items: ActivityItem[]): Promise<void> {
    if (!items.length) return;
    const next = [...items, ...this.data.activity].sort((a, b) => b.at - a.at).slice(0, 50);
    this.data.activity = next;
    this.emit();
    await this.store.set(this.p.activity, { schemaVersion: SCHEMA_VERSION, items: next });
  }

  async saveSync(patch: Partial<SyncState>): Promise<void> {
    const next = { ...this.data.sync, ...patch, schemaVersion: SCHEMA_VERSION };
    this.data.sync = next;
    this.emit();
    await this.store.set(this.p.sync, next);
  }

  async saveSuggestion(s: Suggestion): Promise<void> {
    this.data.suggestion = s;
    this.emit();
    await this.store.set(this.p.suggestion, s);
  }
}

export const app = new App();
