/**
 * Relatore (F4): incontri, briefing prima dell'incontro, appunti → decisioni e azioni, stato
 * condiviso in sola lettura. Il briefing parte dai fatti calcolati dal codice (parole scritte,
 * attività chiuse, segnalazioni, commenti, azioni rimaste aperte); Claude aggiunge solo i punti da
 * discutere. Lo stato condiviso contiene solo numeri e titoli: mai testo della tesi né appunti.
 */
import { fmtInt as it, fmtDayShort, parseDay } from "./format";

const short = (day: string) => fmtDayShort(parseDay(day));

export interface MeetingAction { id: string; text: string; chapterId: string | null; due: string | null; done: boolean; taskId: string | null }
export interface Meeting {
  schemaVersion: number;
  /** Data e ora locali, "YYYY-MM-DDTHH:mm" (ora facoltativa: "YYYY-MM-DD"). */
  when: string;
  title: string;
  mode: "presenza" | "online" | "email";
  topics: string[];
  notes: string;
  decisions: string[];
  actions: MeetingAction[];
  briefing: { facts: string[]; points: string[]; at: string; claudeAt: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

export const MODE_LABEL: Record<Meeting["mode"], string> = { presenza: "In presenza", online: "Online", email: "Per email" };

export const dayOf = (when: string) => when.slice(0, 10);

/** Incontri futuri (da oggi) in ordine, e passati dal più recente. */
export function splitMeetings<T extends { data: Pick<Meeting, "when"> }>(list: T[], today: string): { upcoming: T[]; past: T[] } {
  const upcoming = list.filter((m) => dayOf(m.data.when) >= today).sort((a, b) => a.data.when.localeCompare(b.data.when));
  const past = list.filter((m) => dayOf(m.data.when) < today).sort((a, b) => b.data.when.localeCompare(a.data.when));
  return { upcoming, past };
}

export interface BriefingInput {
  today: string;
  /** Giorno dell'incontro precedente (null se è il primo). */
  since: string | null;
  deadline: string | null;
  /** Parole totali per giorno (storico), per calcolare quante ne sono state scritte da `since`. */
  wordsByDay: Record<string, number>;
  totalWords: number;
  chapters: Array<{ n: number; title: string; status: string; words: number; target: number | null; openComments: number }>;
  tasksDoneSince: string[];
  tasksOpen: Array<{ title: string; due: string | null; priority: number }>;
  findings: { open: number; openHigh: number; resolvedSince: number };
  openActions: Array<{ text: string; from: string }>;
  sourcesAddedSince: number;
  daysToDeadline: number | null;
}


/** Fatti del briefing, calcolati dal codice: frasi brevi, tutte verificabili nell'app. */
export function briefingFacts(x: BriefingInput): string[] {
  const out: string[] = [];
  if (x.daysToDeadline != null) out.push(x.daysToDeadline >= 0 ? `Mancano ${it(x.daysToDeadline)} giorni alla consegna.` : `La consegna è passata da ${it(-x.daysToDeadline)} giorni.`);
  if (x.since) {
    const days = Object.keys(x.wordsByDay).filter((d) => d <= x.since!).sort();
    const base = days.length ? x.wordsByDay[days[days.length - 1]] : null;
    if (base != null) {
      const delta = x.totalWords - base;
      out.push(delta >= 0 ? `Dall'ultimo incontro (${short(x.since)}) hai scritto ${it(delta)} parole: ora sono ${it(x.totalWords)}.` : `Dall'ultimo incontro (${short(x.since)}) il testo è sceso di ${it(-delta)} parole: ora sono ${it(x.totalWords)}.`);
    } else out.push(`La tesi conta ${it(x.totalWords)} parole (nessun dato salvato al giorno dell'ultimo incontro).`);
  } else out.push(`La tesi conta ${it(x.totalWords)} parole.`);
  const byStatus = new Map<string, number>();
  x.chapters.forEach((c) => byStatus.set(c.status, (byStatus.get(c.status) ?? 0) + 1));
  if (x.chapters.length) out.push(`Capitoli: ${[...byStatus].map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", ")}.`);
  const comments = x.chapters.reduce((a, c) => a + c.openComments, 0);
  if (comments) out.push(`${comments === 1 ? "Resta aperto 1 commento" : `Restano aperti ${it(comments)} commenti`} del relatore nel documento.`);
  if (x.tasksDoneSince.length) out.push(`Attività completate${x.since ? " dall'ultimo incontro" : ""}: ${x.tasksDoneSince.slice(0, 6).join("; ")}${x.tasksDoneSince.length > 6 ? ` e altre ${x.tasksDoneSince.length - 6}` : ""}.`);
  const late = x.tasksOpen.filter((t) => t.due && t.due < x.today);
  if (late.length) out.push(`Attività in ritardo: ${late.slice(0, 5).map((t) => t.title).join("; ")}.`);
  if (x.openActions.length) out.push(`Azioni concordate e non ancora chiuse: ${x.openActions.slice(0, 6).map((a) => `${a.text} (dal ${short(a.from)})`).join("; ")}.`);
  if (x.findings.open || x.findings.resolvedSince) out.push(`Revisione: ${it(x.findings.open)} segnalazioni da valutare${x.findings.openHigh ? `, di cui ${it(x.findings.openHigh)} gravi` : ""}${x.findings.resolvedSince ? `; ${it(x.findings.resolvedSince)} risolte dall'ultimo incontro` : ""}.`);
  if (x.sourcesAddedSince) out.push(`${x.sourcesAddedSince === 1 ? "1 fonte nuova" : `${it(x.sourcesAddedSince)} fonti nuove`} in biblioteca${x.since ? " dall'ultimo incontro" : ""}.`);
  return out;
}

export function briefingPrompt(facts: string[], topics: string[], thesisTitle: string, chapters: BriefingInput["chapters"]): string {
  return [
    "Prepari lo studente a un incontro con il relatore della tesi. Dai fatti qui sotto (calcolati dall'app, non metterli in dubbio) proponi al massimo 6 punti da discutere o domande da fare al relatore, concreti e brevi, in italiano.",
    "Non inventare progressi, dati o problemi che non risultano dai fatti. Se un punto è una tua interpretazione, formulalo come domanda.",
    "",
    `Tesi: ${thesisTitle || "(titolo non indicato)"}`,
    `Capitoli:\n${chapters.map((c) => `${c.n}. ${c.title} — ${c.status}, ${c.words} parole${c.target ? ` su ${c.target}` : ""}`).join("\n")}`,
    `Fatti:\n${facts.map((f) => `- ${f}`).join("\n")}`,
    topics.length ? `Argomenti che lo studente vuole affrontare:\n${topics.map((t) => `- ${t}`).join("\n")}` : "",
    "",
    'Rispondi solo con JSON: {"points":["…"]}',
  ].filter(Boolean).join("\n");
}

export function parsePoints(raw: unknown): string[] {
  const list = Array.isArray((raw as { points?: unknown })?.points) ? (raw as { points: unknown[] }).points : [];
  return list.filter((p): p is string => typeof p === "string" && p.trim().length > 3).map((p) => p.trim().slice(0, 400)).slice(0, 8);
}

export function briefingMarkdown(m: Pick<Meeting, "when" | "title" | "topics" | "briefing">, thesisTitle: string): string {
  const b = m.briefing;
  return [
    `# Briefing · ${m.title || "Incontro con il relatore"} · ${m.when.replace("T", " ")}`,
    thesisTitle ? `Tesi: ${thesisTitle}` : "",
    "",
    "## Situazione (dati dell'app)",
    ...(b?.facts ?? []).map((f) => `- ${f}`),
    m.topics.length ? "\n## Argomenti da affrontare" : "",
    ...m.topics.map((t) => `- ${t}`),
    b?.points.length ? "\n## Punti proposti da Claude" : "",
    ...(b?.points ?? []).map((p) => `- ${p}`),
    "",
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

/* ---------------- appunti → decisioni e azioni ---------------- */

export function notesPrompt(notes: string, chapters: Array<{ id: string; n: number; title: string }>, today: string): string {
  return [
    "Ecco gli appunti, anche disordinati, che lo studente ha preso durante un incontro con il relatore della tesi. Estrai:",
    "- \"decisions\": le decisioni prese (frasi brevi);",
    "- \"actions\": le cose da fare, ognuna con \"text\" (verbo all'infinito), \"chapter\" (numero del capitolo o null) e \"due\" (data YYYY-MM-DD solo se negli appunti c'è una scadenza, altrimenti null);",
    "- \"questions\": i dubbi rimasti aperti.",
    "Usa solo ciò che c'è negli appunti: non aggiungere nulla.",
    `Oggi è ${today}. Capitoli: ${chapters.map((c) => `${c.n}. ${c.title}`).join("; ") || "nessuno"}.`,
    "",
    "Appunti:",
    notes.slice(0, 20_000),
    "",
    'Rispondi solo con JSON: {"decisions":["…"],"actions":[{"text":"…","chapter":2,"due":null}],"questions":["…"]}',
  ].join("\n");
}

export interface NotesResult { decisions: string[]; actions: Array<{ text: string; chapterId: string | null; due: string | null }>; questions: string[] }

export function parseNotes(raw: unknown, chapters: Array<{ id: string; n: number }>): NotesResult {
  const o = (raw ?? {}) as Record<string, unknown>;
  const strs = (v: unknown, max: number) => (Array.isArray(v) ? v : []).filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim().slice(0, 300)).slice(0, max);
  const actions = (Array.isArray(o.actions) ? o.actions : []).flatMap((a) => {
    if (!a || typeof a !== "object") return [];
    const r = a as Record<string, unknown>;
    const text = typeof r.text === "string" ? r.text.trim().slice(0, 200) : "";
    if (!text) return [];
    const n = Number(r.chapter);
    const chapterId = Number.isInteger(n) ? chapters.find((c) => c.n === n)?.id ?? null : null;
    const due = typeof r.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.due) ? r.due : null;
    return [{ text, chapterId, due }];
  }).slice(0, 20);
  return { decisions: strs(o.decisions, 15), actions, questions: strs(o.questions, 10) };
}

/** Azioni degli incontri non ancora fatte (né collegate a un'attività completata). */
export function openActions<T extends { data: Meeting }>(meetings: T[], taskDone: (taskId: string) => boolean): Array<{ meetingId: string; action: MeetingAction; from: string }> {
  const out: Array<{ meetingId: string; action: MeetingAction; from: string }> = [];
  for (const m of meetings) for (const a of m.data.actions) if (!a.done && !(a.taskId && taskDone(a.taskId))) out.push({ meetingId: (m as unknown as { id: string }).id, action: a, from: dayOf(m.data.when) });
  return out;
}

/* ---------------- stato condiviso con il relatore ---------------- */

export interface SharedStatus {
  schemaVersion: number;
  title: string;
  student: string;
  course: string;
  deadline: string | null;
  progress: number;
  totalWords: number;
  targetWords: number | null;
  chapters: Array<{ n: number; title: string; status: string; words: number; target: number | null }>;
  nextMeeting: { when: string; title: string; topics: string[] } | null;
  decisions: Array<{ date: string; text: string }>;
  actions: Array<{ text: string; done: boolean; due: string | null }>;
  updatedAt: string;
}

export interface SharedInput {
  title: string; student: string; course: string; deadline: string | null; progress: number; totalWords: number; targetWords: number | null;
  chapters: SharedStatus["chapters"];
  meetings: Meeting[];
  include: { topics: boolean; decisions: boolean; actions: boolean };
  today: string;
  now: string;
  taskDone: (taskId: string) => boolean;
}

/** Istantanea per il relatore: solo ciò che è elencato qui esce dall'area privata. */
export function sharedStatus(x: SharedInput, schemaVersion: number): SharedStatus {
  const next = x.meetings.filter((m) => dayOf(m.when) >= x.today).sort((a, b) => a.when.localeCompare(b.when))[0];
  const past = x.meetings.filter((m) => dayOf(m.when) < x.today).sort((a, b) => b.when.localeCompare(a.when));
  return {
    schemaVersion,
    title: x.title.slice(0, 300),
    student: x.student.slice(0, 120),
    course: x.course.slice(0, 200),
    deadline: x.deadline,
    progress: Math.round(Math.max(0, Math.min(1, x.progress)) * 100) / 100,
    totalWords: x.totalWords,
    targetWords: x.targetWords,
    chapters: x.chapters.slice(0, 40).map((c) => ({ n: c.n, title: c.title.slice(0, 200), status: c.status, words: c.words, target: c.target })),
    nextMeeting: next ? { when: next.when, title: next.title.slice(0, 200), topics: x.include.topics ? next.topics.slice(0, 10).map((t) => t.slice(0, 200)) : [] } : null,
    decisions: x.include.decisions ? past.flatMap((m) => m.decisions.map((text) => ({ date: dayOf(m.when), text: text.slice(0, 300) }))).slice(0, 12) : [],
    actions: x.include.actions ? past.flatMap((m) => m.actions.map((a) => ({ text: a.text.slice(0, 200), done: a.done || (!!a.taskId && x.taskDone(a.taskId)), due: a.due }))).slice(0, 20) : [],
    updatedAt: x.now,
  };
}
