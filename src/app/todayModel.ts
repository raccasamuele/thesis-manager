/** Dal database al modello della Home: solo calcoli deterministici (PLAN §2.6). */
import type { TodayModel } from "../views/today";
import type { AppData } from "./state";
import { dayKey, daysBetween, parseDay } from "../core/format";
import { thesisProgress, thesisTotals } from "../core/progress";
import { dailyWritten, mergeYears } from "../core/history";
import { compactSummary, type SummaryInput } from "../core/summary";
import { inputOf } from "../views/thesis";

export function todayTasks(d: AppData, now: Date) {
  const today = dayKey(now);
  return d.tasks.filter((t) => {
    const x = t.data;
    if (x.status === "done") return !!x.doneAt && dayKey(new Date(x.doneAt)) === today;
    return (x.due != null && x.due <= today) || x.status === "doing" || x.priority === 3;
  });
}

export function buildToday(d: AppData, now: Date, canSuggest: boolean): TodayModel {
  const live = d.chapters.filter((c) => !c.data.missing);
  const inputs = live.map((c) => inputOf(c.data));
  const totals = thesisTotals(inputs);
  const p = d.project;
  const today = dayKey(now);
  const chapterName = (id: string | null) => {
    const i = live.findIndex((c) => c.id === id);
    return i >= 0 ? `${i + 1} · ${live[i].data.title}` : undefined;
  };
  const tasks = todayTasks(d, now)
    .sort((a, b) => Number(a.data.status === "done") - Number(b.data.status === "done") || (a.data.due ?? "9999").localeCompare(b.data.due ?? "9999") || b.data.priority - a.data.priority)
    .slice(0, 10)
    .map((t) => ({ id: t.id, title: t.data.title, prio: t.data.priority, chapter: chapterName(t.data.chapterId), estimateMin: t.data.estimateMin ?? undefined, due: t.data.due ?? undefined, done: t.data.status === "done" }));

  const deadlines: TodayModel["deadlines"] = [];
  if (p?.deadline) deadlines.push({ date: p.deadline, label: "Consegna della tesi", kind: "consegna" });
  for (const m of p?.milestones ?? []) deadlines.push({ date: m.date, label: m.label, kind: "relatore" });
  for (const t of d.tasks) if (t.data.due && t.data.status !== "done" && t.data.due >= today) deadlines.push({ date: t.data.due, label: t.data.title, kind: "attività" });
  deadlines.sort((a, b) => a.date.localeCompare(b.date));

  const days = mergeYears(Object.values(d.history));
  const written = dailyWritten(days, now, 14);
  const targetTotal = totals.targetWords || p?.targetWords || 0;
  return {
    today,
    start: p?.startDate ?? null,
    deadline: p?.deadline ?? null,
    milestones: (p?.milestones ?? []).map((m) => ({ label: m.label, date: m.date })),
    progress: {
      value: thesisProgress(inputs),
      parts: [
        { label: "Obiettivi coperti", done: totals.objectivesDone, total: totals.objectivesTotal },
        { label: "Parole", done: totals.words, total: targetTotal || null },
        { label: "Rivisti dal relatore", done: totals.reviewed, total: totals.chapters },
        { label: "Commenti del relatore aperti", done: totals.openComments, total: null },
      ],
    },
    tasks,
    chapters: live.map((c, i) => ({ id: c.id, n: String(i + 1), title: c.data.title, status: c.data.status, words: c.data.words, target: c.data.targetWords ?? 0 })),
    deadlines,
    changes: d.activity.slice(0, 6).map((a) => ({ kind: a.kind === "comment" ? "comment" : a.kind === "edit" ? "edit" : "sync", title: a.title, detail: a.detail, delta: a.delta, at: a.at })),
    words: { days: written, total: totals.words },
    suggestion: d.suggestion ? { items: d.suggestion.items, at: d.suggestion.at } : null,
    canSuggest,
  };
}

export function summaryFor(d: AppData, now: Date): string {
  const live = d.chapters.filter((c) => !c.data.missing);
  const days = mergeYears(Object.values(d.history));
  const inp: SummaryInput = {
    today: dayKey(now),
    deadline: d.project?.deadline ?? null,
    milestones: d.project?.milestones ?? [],
    chapters: live.map((c, i) => ({ n: String(i + 1), title: c.data.title, status: c.data.status, words: c.data.words, target: c.data.targetWords, openComments: c.data.comments.filter((x) => !x.resolved).length, objectivesOpen: c.data.objectives.filter((o) => !o.done).length })),
    tasks: d.tasks.map((t) => ({ title: t.data.title, priority: t.data.priority, estimateMin: t.data.estimateMin, due: t.data.due, status: t.data.status, chapter: live.findIndex((c) => c.id === t.data.chapterId) >= 0 ? String(live.findIndex((c) => c.id === t.data.chapterId) + 1) : null })),
    wordsLast7: dailyWritten(days, now, 7).reduce((a, b) => a + b, 0),
  };
  return compactSummary(inp);
}

export { daysBetween, parseDay };
