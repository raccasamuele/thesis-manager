/**
 * Discussione (F5): domande probabili in `project/defenseQ/<id>` con le ultime prove di risposta,
 * impostazioni e ultima prova a tempo in `project/meta/defense`.
 */
import { app } from "./state";
import { logAi } from "./aiLog";
import { sampleError } from "./sources";
import { review, loadText } from "./review";
import { gl } from "./glossary";
import { cap } from "../runtime/caps";
import { SCHEMA_VERSION, nowIso } from "../data/schema";
import type { Doc } from "../data/store";
import { outlineOf } from "../core/review";
import { questionsPrompt, parseQuestions, feedbackPrompt, parseFeedback, speechStats, type DefenseQuestion, type Feedback, type SpeechStats } from "../core/defense";

export interface Attempt { at: string; answer: string; seconds: number; stats: Pick<SpeechStats, "words" | "wpm" | "fillerTotal">; feedback: Feedback | null }
export interface QuestionDoc extends DefenseQuestion { schemaVersion: number; origin: "manuale" | "claude"; ready: boolean; attempts: Attempt[]; createdAt: string; updatedAt: string }
export interface DefensePrefs { schemaVersion: number; minutes: number; lastRun: { at: string; sections: Array<{ title: string; planned: number; actual: number }> } | null }

export const def = {
  questions: [] as Array<Doc<QuestionDoc>>,
  prefs: { schemaVersion: SCHEMA_VERSION, minutes: 15, lastRun: null } as DefensePrefs,
  canDictate: false,
  canSpeak: false,
};

let started = false;
const qcol = () => `${app.p.project}/defenseQ`;
const prefsPath = () => `${app.p.project}/meta/defense`;

export function initDefense(): void {
  if (started) return;
  started = true;
  const noop = () => undefined;
  void cap("dictation").then((d) => { def.canDictate = !!d; app.emit(); });
  void cap("tts").then((t) => { def.canSpeak = !!t; app.emit(); });
  app.store.watch(qcol(), (list) => { def.questions = list.map((d) => ({ id: d.id, data: d.data as unknown as QuestionDoc })).sort((a, b) => a.data.createdAt.localeCompare(b.data.createdAt)); app.emit(); }, noop);
  app.store.watchDoc(prefsPath(), (d) => { if (d) def.prefs = { ...def.prefs, ...(d as unknown as DefensePrefs) }; app.emit(); }, noop);
}

export async function savePrefs(patch: Partial<DefensePrefs>): Promise<void> {
  def.prefs = { ...def.prefs, ...patch, schemaVersion: SCHEMA_VERSION };
  app.emit();
  await app.store.set(prefsPath(), def.prefs);
}

export const newQuestion = (p: Partial<QuestionDoc> = {}): QuestionDoc => ({ schemaVersion: SCHEMA_VERSION, text: "", area: "contesto", why: "", chapterId: null, origin: "manuale", ready: false, attempts: [], createdAt: nowIso(), updatedAt: nowIso(), ...p });

export async function saveQuestion(id: string | null, q: QuestionDoc): Promise<string> {
  const qid = id ?? app.store.newId(qcol());
  const data = { ...q, updatedAt: nowIso() };
  const i = def.questions.findIndex((x) => x.id === qid);
  if (i >= 0) def.questions[i] = { id: qid, data }; else def.questions.push({ id: qid, data });
  app.emit();
  await app.store.set(`${qcol()}/${qid}`, data);
  return qid;
}

export async function deleteQuestion(id: string): Promise<void> {
  def.questions = def.questions.filter((q) => q.id !== id);
  app.emit();
  await app.store.delete(`${qcol()}/${id}`);
}

const live = () => app.data.chapters.filter((c) => !c.data.missing);

async function outlines() {
  const out: Array<{ id: string; n: number; title: string; outline: string }> = [];
  for (const [i, c] of live().entries()) {
    const t = await loadText(c.id);
    out.push({ id: c.id, n: i + 1, title: c.data.title, outline: t ? outlineOf(t.blocks).slice(0, 3000) : "" });
  }
  return out;
}

export async function generateQuestions(signal?: AbortSignal): Promise<number> {
  const sample = await cap("sample");
  if (!sample) throw new Error("Claude non è disponibile in questa vista.");
  const chs = await outlines();
  if (!chs.length) throw new Error("Servono i capitoli della tesi: sincronizza prima il documento.");
  const weak = review.findings.filter((f) => f.data.status !== "rejected" && f.data.status !== "resolved" && f.data.severity !== "bassa").slice(0, 12).map((f) => f.data.title);
  const prompt = questionsPrompt({ title: app.data.project?.title ?? "", chapters: chs, weak, glossary: gl.entries.slice(0, 40).map((e) => e.data.symbol) }, def.questions.map((q) => q.data.text));
  let raw: unknown;
  try { raw = await sample.json(prompt, { modelTier: "default", signal }); } catch (e) { throw new Error(sampleError(e)); }
  const list = parseQuestions(raw, chs);
  if (!list.length) throw new Error("Claude non ha proposto domande: riprova.");
  for (const q of list) await saveQuestion(null, newQuestion({ ...q, origin: "claude" }));
  void logAi({ kind: "discussione", what: `Domande probabili: ${list.length}`, tier: "default", inChars: prompt.length, outChars: JSON.stringify(raw ?? "").length });
  return list.length;
}

/** Salva una prova di risposta; se `withClaude`, aggiunge il commento di Claude. */
export async function recordAttempt(id: string, answer: string, seconds: number, withClaude: boolean, signal?: AbortSignal): Promise<Attempt> {
  const q = def.questions.find((x) => x.id === id);
  if (!q) throw new Error("Domanda non trovata.");
  const stats = speechStats(answer, seconds);
  let feedback: Feedback | null = null;
  if (withClaude) {
    const sample = await cap("sample");
    if (!sample) throw new Error("Claude non è disponibile in questa vista.");
    const chs = await outlines();
    const ch = q.data.chapterId ? chs.find((c) => c.id === q.data.chapterId) : null;
    const ctx = [app.data.project?.title ?? "", ...(ch ? [`Capitolo ${ch.n}: ${ch.title}\n${ch.outline}`] : chs.map((c) => `Capitolo ${c.n}: ${c.title}\n${c.outline}`))].join("\n\n");
    const prompt = feedbackPrompt(q.data.text, answer, ctx, stats);
    let raw: unknown;
    try { raw = await sample.json(prompt, { modelTier: "default", signal }); } catch (e) { throw new Error(sampleError(e)); }
    feedback = parseFeedback(raw);
    void logAi({ kind: "discussione", what: `Commento a una risposta: ${q.data.text.slice(0, 80)}`, tier: "default", inChars: prompt.length, outChars: JSON.stringify(raw ?? "").length });
  }
  const at: Attempt = { at: nowIso(), answer: answer.slice(0, 8000), seconds, stats: { words: stats.words, wpm: stats.wpm, fillerTotal: stats.fillerTotal }, feedback };
  await saveQuestion(id, { ...q.data, attempts: [at, ...q.data.attempts].slice(0, 3) });
  return at;
}
