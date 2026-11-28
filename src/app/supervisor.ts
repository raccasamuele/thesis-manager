/**
 * Relatore (F4): incontri in `project/meetings/<id>`, preferenze di condivisione in
 * `project/meta/share`, istantanea per il relatore in `shared/status` (fuori dall'area privata,
 * scritta solo dal proprietario dell'app e solo su azione esplicita). Non scrive mai nella tesi.
 */
import { app } from "./state";
import { logAi } from "./aiLog";
import { sampleError } from "./sources";
import { review } from "./review";
import { cap } from "../runtime/caps";
import { SCHEMA_VERSION, newTask, nowIso } from "../data/schema";
import type { Doc } from "../data/store";
import { mergeYears } from "../core/history";
import { dayKey, daysBetween, parseDay } from "../core/format";
import { thesisProgress, thesisTotals } from "../core/progress";
import {
  briefingFacts, briefingPrompt, parsePoints, notesPrompt, parseNotes, openActions, sharedStatus, splitMeetings, dayOf,
  type Meeting, type MeetingAction, type NotesResult, type SharedStatus,
} from "../core/supervisor";
import { CHAPTER_STATUS } from "../views/today";

const CHAPTER_STATUS_TEXT: Record<string, string> = Object.fromEntries(Object.entries(CHAPTER_STATUS).map(([k, v]) => [k, v.label]));

export interface SharePrefs { schemaVersion: number; student: string; include: { topics: boolean; decisions: boolean; actions: boolean }; publishedAt: string | null }

export const SHARED_PATH = "shared/status";
const defaultShare = (): SharePrefs => ({ schemaVersion: SCHEMA_VERSION, student: "", include: { topics: true, decisions: true, actions: true }, publishedAt: null });

export const sup = {
  meetings: [] as Array<Doc<Meeting>>,
  share: defaultShare(),
  isOwner: false,
  canSample: false,
};

let started = false;
const col = () => `${app.p.project}/meetings`;
const sharePath = () => `${app.p.project}/meta/share`;
const today = () => dayKey(new Date());

export const newMeeting = (partial: Partial<Meeting> = {}): Meeting => {
  const t = nowIso();
  return { schemaVersion: SCHEMA_VERSION, when: today(), title: "", mode: "presenza", topics: [], notes: "", decisions: [], actions: [], briefing: null, createdAt: t, updatedAt: t, ...partial };
};

export function initSupervisor(): void {
  if (started) return;
  started = true;
  const noop = () => undefined;
  void cap("sample").then((s) => { sup.canSample = !!s; app.emit(); });
  void cap("user").then(async (u) => { sup.isOwner = (await u?.isOwner().catch(() => false)) ?? false; app.emit(); });
  app.store.watch(col(), (list) => {
    sup.meetings = list.map((d) => ({ id: d.id, data: { ...newMeeting(), ...(d.data as unknown as Meeting) } }));
    app.emit();
  }, noop);
  app.store.watchDoc(sharePath(), (d) => {
    const v = d as unknown as SharePrefs | undefined;
    sup.share = v ? { ...defaultShare(), ...v, include: { ...defaultShare().include, ...v.include } } : defaultShare();
    app.emit();
  }, noop);
}

export const meetingsSplit = () => splitMeetings(sup.meetings, today());
export const nextMeeting = () => meetingsSplit().upcoming[0] ?? null;
const taskDone = (id: string) => app.data.tasks.find((t) => t.id === id)?.data.status === "done";
export const pendingActions = () => openActions(sup.meetings, taskDone);
export const actionDone = (a: MeetingAction) => a.done || (!!a.taskId && taskDone(a.taskId));

export async function saveMeeting(id: string | null, m: Meeting): Promise<string> {
  const mid = id ?? app.store.newId(col());
  const data = { ...m, updatedAt: nowIso() };
  const i = sup.meetings.findIndex((x) => x.id === mid);
  if (i >= 0) sup.meetings[i] = { id: mid, data }; else sup.meetings.push({ id: mid, data });
  app.emit();
  await app.store.set(`${col()}/${mid}`, data);
  return mid;
}

export async function deleteMeeting(id: string): Promise<void> {
  sup.meetings = sup.meetings.filter((m) => m.id !== id);
  app.emit();
  await app.store.delete(`${col()}/${id}`);
}

const live = () => app.data.chapters.filter((c) => !c.data.missing);

/* ---------------- briefing ---------------- */

/** Fatti calcolati dal codice per un incontro: tutto dai dati dell'app, niente IA. */
export function factsFor(meetingId: string | null): string[] {
  const t = today();
  const m = meetingId ? sup.meetings.find((x) => x.id === meetingId) : null;
  const ref = m ? dayOf(m.data.when) : t;
  const prev = sup.meetings.filter((x) => x.id !== meetingId && dayOf(x.data.when) < ref).sort((a, b) => b.data.when.localeCompare(a.data.when))[0];
  const since = prev ? dayOf(prev.data.when) : null;
  const days = mergeYears(Object.values(app.data.history));
  const wordsByDay = Object.fromEntries(Object.entries(days).map(([k, v]) => [k, v.total]));
  const chs = live();
  const p = app.data.project;
  const sinceIso = since ?? "";
  return briefingFacts({
    today: t,
    since,
    deadline: p?.deadline ?? null,
    wordsByDay,
    totalWords: chs.reduce((a, c) => a + c.data.words, 0),
    chapters: chs.map((c, i) => ({ n: i + 1, title: c.data.title, status: CHAPTER_STATUS_TEXT[c.data.status] ?? c.data.status, words: c.data.words, target: c.data.targetWords, openComments: c.data.comments.filter((x) => !x.resolved).length })),
    tasksDoneSince: app.data.tasks.filter((x) => x.data.status === "done" && (!since || (x.data.doneAt ?? "") >= sinceIso)).map((x) => x.data.title),
    tasksOpen: app.data.tasks.filter((x) => x.data.status !== "done").map((x) => ({ title: x.data.title, due: x.data.due, priority: x.data.priority })),
    findings: {
      open: review.findings.filter((f) => f.data.status === "open").length,
      openHigh: review.findings.filter((f) => f.data.status === "open" && f.data.severity === "alta").length,
      resolvedSince: since ? review.findings.filter((f) => f.data.status === "resolved" && f.data.updatedAt >= sinceIso).length : 0,
    },
    openActions: pendingActions().filter((a) => a.meetingId !== meetingId).map((a) => ({ text: a.action.text, from: a.from })),
    sourcesAddedSince: app.data.sources.filter((s) => !since || (s.data.createdAt ?? "") >= sinceIso).length,
    daysToDeadline: p?.deadline ? daysBetween(parseDay(t), parseDay(p.deadline)) : null,
  });
}

/** Rigenera i fatti; se `withClaude`, aggiunge i punti da discutere proposti da Claude. */
export async function generateBriefing(meetingId: string, withClaude: boolean, signal?: AbortSignal): Promise<void> {
  const m = sup.meetings.find((x) => x.id === meetingId);
  if (!m) throw new Error("Incontro non trovato.");
  const facts = factsFor(meetingId);
  let points = m.data.briefing?.points ?? [];
  let claudeAt = m.data.briefing?.claudeAt ?? null;
  if (withClaude) {
    const sample = await cap("sample");
    if (!sample) throw new Error("Claude non è disponibile in questa vista: i fatti sono comunque aggiornati.");
    const chs = live().map((c, i) => ({ n: i + 1, title: c.data.title, status: CHAPTER_STATUS_TEXT[c.data.status] ?? c.data.status, words: c.data.words, target: c.data.targetWords, openComments: 0 }));
    const prompt = briefingPrompt(facts, m.data.topics, app.data.project?.title ?? "", chs);
    let raw: unknown;
    try { raw = await sample.json(prompt, { modelTier: "default", signal }); } catch (e) { throw new Error(sampleError(e)); }
    points = parsePoints(raw);
    if (!points.length) throw new Error("Claude non ha proposto punti: riprova.");
    claudeAt = nowIso();
    void logAi({ kind: "briefing", what: `Briefing · ${m.data.title || dayOf(m.data.when)}`, tier: "default", inChars: prompt.length, outChars: JSON.stringify(raw ?? "").length });
  }
  await saveMeeting(meetingId, { ...m.data, briefing: { facts, points, at: nowIso(), claudeAt } });
}

/* ---------------- appunti → decisioni e azioni ---------------- */

export async function extractNotes(notes: string, signal?: AbortSignal): Promise<NotesResult> {
  const sample = await cap("sample");
  if (!sample) throw new Error("Claude non è disponibile in questa vista.");
  if (!notes.trim()) throw new Error("Scrivi o incolla prima gli appunti dell'incontro.");
  const chs = live().map((c, i) => ({ id: c.id, n: i + 1, title: c.data.title }));
  const prompt = notesPrompt(notes, chs, today());
  let raw: unknown;
  try { raw = await sample.json(prompt, { modelTier: "default", signal }); } catch (e) { throw new Error(sampleError(e)); }
  const r = parseNotes(raw, chs);
  if (!r.decisions.length && !r.actions.length && !r.questions.length) throw new Error("Negli appunti Claude non ha trovato decisioni né cose da fare.");
  void logAi({ kind: "appunti", what: `Appunti dell'incontro: ${r.decisions.length} decisioni, ${r.actions.length} azioni`, tier: "default", inChars: prompt.length, outChars: JSON.stringify(raw ?? "").length });
  return r;
}

/** Crea nel Piano un'attività per ogni azione scelta e la collega all'azione dell'incontro. */
export async function actionsToTasks(meetingId: string, actionIds: string[]): Promise<number> {
  const m = sup.meetings.find((x) => x.id === meetingId);
  if (!m) return 0;
  let n = 0;
  const actions: MeetingAction[] = [];
  for (const a of m.data.actions) {
    if (actionIds.includes(a.id) && !a.taskId) {
      const taskId = await app.saveTask(null, newTask({ title: a.text, chapterId: a.chapterId, due: a.due, priority: 2, notes: `Dall'incontro con il relatore del ${dayOf(m.data.when)}.` }));
      actions.push({ ...a, taskId });
      n++;
    } else actions.push(a);
  }
  if (n) await saveMeeting(meetingId, { ...m.data, actions });
  return n;
}

/* ---------------- stato condiviso con il relatore ---------------- */

export async function saveShare(patch: Partial<SharePrefs>): Promise<void> {
  sup.share = { ...sup.share, ...patch, schemaVersion: SCHEMA_VERSION };
  app.emit();
  await app.store.set(sharePath(), sup.share);
}

export function buildShared(): SharedStatus {
  const p = app.data.project;
  const chs = live();
  const inputs = chs.map((c) => ({ status: c.data.status, words: c.data.words, targetWords: c.data.targetWords, objectives: c.data.objectives, supervisorReviewed: c.data.supervisorReviewed, openComments: c.data.comments.filter((x) => !x.resolved).length }));
  const totals = thesisTotals(inputs);
  return sharedStatus({
    title: p?.title ?? "",
    student: sup.share.student,
    course: [p?.course, p?.university].filter(Boolean).join(" · "),
    deadline: p?.deadline ?? null,
    progress: thesisProgress(inputs),
    totalWords: totals.words,
    targetWords: totals.targetWords || p?.targetWords || null,
    chapters: chs.map((c, i) => ({ n: i + 1, title: c.data.title, status: CHAPTER_STATUS_TEXT[c.data.status] ?? c.data.status, words: c.data.words, target: c.data.targetWords })),
    meetings: sup.meetings.map((m) => m.data),
    include: sup.share.include,
    today: today(),
    now: nowIso(),
    taskDone,
  }, SCHEMA_VERSION);
}

/** Pubblica (o aggiorna) l'istantanea per il relatore. Solo il proprietario dell'app può farlo. */
export async function publishShared(): Promise<void> {
  if (!app.data.persistent) throw new Error("Nell'anteprima locale non c'è un database da condividere.");
  if (!sup.isOwner) throw new Error("Solo chi ha pubblicato l'app può condividere lo stato con il relatore.");
  await app.store.set(SHARED_PATH, buildShared());
  await saveShare({ publishedAt: nowIso() });
}

export async function unpublishShared(): Promise<void> {
  if (!sup.isOwner) throw new Error("Solo chi ha pubblicato l'app può ritirare lo stato condiviso.");
  await app.store.delete(SHARED_PATH);
  await saveShare({ publishedAt: null });
}

/** Per la vista del relatore: l'istantanea pubblicata, se c'è. */
export async function readShared(): Promise<SharedStatus | null> {
  const d = (await app.store.get(SHARED_PATH).catch(() => undefined)) as unknown as SharedStatus | undefined;
  return d?.chapters ? d : null;
}
