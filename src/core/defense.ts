/**
 * Preparazione della discussione (F5): tempi della presentazione e statistiche delle risposte
 * calcolati dal codice; Claude propone le domande probabili e commenta le risposte di prova.
 */
import { fmtInt } from "./format";

export interface PlanSection { title: string; minutes: number }

/** Divide i minuti tra introduzione, capitoli (in proporzione alle parole) e conclusioni, a mezzi minuti. */
export function presentationPlan(chapters: Array<{ title: string; words: number }>, minutes: number): PlanSection[] {
  const total = Math.max(3, Math.round(minutes * 2) / 2);
  const edge = total >= 10 ? 1.5 : 1;
  const body = total - 2 * edge;
  const words = chapters.reduce((a, c) => a + Math.max(c.words, 1), 0);
  const raw = chapters.map((c) => (body * Math.max(c.words, 1)) / (words || 1));
  const half = raw.map((x) => Math.max(0.5, Math.floor(x * 2) / 2));
  let left = Math.round((body - half.reduce((a, b) => a + b, 0)) * 2);
  const order = raw.map((x, i) => [x * 2 - Math.floor(x * 2), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length, left--) half[order[k][1]] += 0.5;
  return [{ title: "Introduzione e obiettivi", minutes: edge }, ...chapters.map((c, i) => ({ title: c.title, minutes: half[i] })), { title: "Conclusioni e sviluppi", minutes: edge }];
}

export const fmtClock = (sec: number) => `${sec < 0 ? "-" : ""}${Math.floor(Math.abs(sec) / 60)}:${String(Math.floor(Math.abs(sec) % 60)).padStart(2, "0")}`;

export const FILLERS = ["cioè", "praticamente", "diciamo", "allora", "tipo", "insomma", "comunque", "ehm", "eh", "boh", "un attimo", "in un certo senso", "per così dire"];

export interface SpeechStats { words: number; seconds: number; wpm: number | null; fillers: Array<[string, number]>; fillerTotal: number; notes: string[] }

/** Parole, ritmo e intercalari di una risposta (target: 45–120 s, 110–160 parole al minuto). */
export function speechStats(text: string, seconds: number): SpeechStats {
  const low = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ")} `;
  const words = low.trim() ? low.trim().split(" ").length : 0;
  const fillers = FILLERS.map((f) => [f, low.split(` ${f} `).length - 1] as [string, number]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const fillerTotal = fillers.reduce((a, [, n]) => a + n, 0);
  const wpm = seconds >= 10 && words ? Math.round((words / seconds) * 60) : null;
  const notes: string[] = [];
  if (seconds && seconds < 30) notes.push("Risposta molto breve: per una domanda della commissione punta a 45–90 secondi.");
  if (seconds > 150) notes.push(`Risposta lunga (${fmtClock(seconds)}): prova a stare sotto i 2 minuti.`);
  if (wpm && wpm > 170) notes.push(`Parli veloce (${wpm} parole al minuto): rallenta sotto 160.`);
  if (wpm && wpm < 95) notes.push(`Ritmo lento (${wpm} parole al minuto) o molte pause.`);
  if (words && fillerTotal / words > 0.03) notes.push(`${fmtInt(fillerTotal)} intercalari su ${fmtInt(words)} parole: il più frequente è «${fillers[0][0]}».`);
  return { words, seconds, wpm, fillers, fillerTotal, notes };
}

/* ---------------- domande probabili ---------------- */

export type QuestionArea = "metodo" | "risultati" | "limiti" | "fonti" | "definizioni" | "contesto";
export const AREA_LABEL: Record<QuestionArea, string> = { metodo: "Metodo", risultati: "Risultati", limiti: "Limiti", fonti: "Fonti", definizioni: "Definizioni", contesto: "Contesto" };

export interface DefenseQuestion { text: string; area: QuestionArea; why: string; chapterId: string | null }

export interface DefenseContext {
  title: string;
  chapters: Array<{ n: number; title: string; outline: string }>;
  weak: string[];
  glossary: string[];
}

export function questionsPrompt(x: DefenseContext, known: string[]): string {
  return [
    "Sei un membro della commissione di laurea. Dalla struttura della tesi qui sotto proponi da 8 a 12 domande che la commissione potrebbe fare nella discussione, in italiano, brevi e dirette, distribuite tra metodo, risultati, limiti, fonti, definizioni e contesto.",
    "Per ognuna indica perché potrebbe essere chiesta, citando solo elementi presenti qui sotto. Non inventare contenuti della tesi.",
    `Tesi: ${x.title || "(titolo non indicato)"}`,
    ...x.chapters.map((c) => `Capitolo ${c.n}: ${c.title}\n${c.outline}`),
    x.weak.length ? `Punti deboli già noti (revisione e affermazioni senza fonte):\n${x.weak.map((w) => `- ${w}`).join("\n")}` : "",
    x.glossary.length ? `Simboli e sigle: ${x.glossary.join(", ")}` : "",
    known.length ? `Domande già in elenco (non ripeterle):\n${known.map((k) => `- ${k}`).join("\n")}` : "",
    'Rispondi solo con JSON: {"questions":[{"text":"…","area":"metodo","why":"…","chapter":2}]}',
  ].filter(Boolean).join("\n\n");
}

export function parseQuestions(raw: unknown, chapters: Array<{ id: string; n: number }>): DefenseQuestion[] {
  const list = Array.isArray((raw as { questions?: unknown })?.questions) ? (raw as { questions: unknown[] }).questions : [];
  return list.flatMap((q) => {
    const r = (q ?? {}) as Record<string, unknown>;
    const text = typeof r.text === "string" ? r.text.trim().slice(0, 300) : "";
    if (text.length < 8) return [];
    const area = (Object.keys(AREA_LABEL) as QuestionArea[]).includes(r.area as QuestionArea) ? (r.area as QuestionArea) : "contesto";
    const n = Number(r.chapter);
    return [{ text, area, why: typeof r.why === "string" ? r.why.trim().slice(0, 300) : "", chapterId: Number.isInteger(n) ? chapters.find((c) => c.n === n)?.id ?? null : null }];
  }).slice(0, 15);
}

/* ---------------- commento a una risposta ---------------- */

export interface Feedback { good: string[]; missing: string[]; better: string }

export function feedbackPrompt(question: string, answer: string, context: string, stats: SpeechStats): string {
  return [
    "Lo studente si sta esercitando per la discussione della tesi. Commenta la sua risposta alla domanda della commissione: cosa funziona, cosa manca o è impreciso, e una versione migliore in 3–5 frasi che usi solo ciò che lo studente ha detto o ciò che risulta dal contesto. Non inventare dati, numeri o riferimenti: se servono, scrivi [DATO MANCANTE: …].",
    `Domanda: ${question}`,
    `Risposta (trascritta, ${stats.words} parole in ${stats.seconds} s):\n${answer.slice(0, 6000)}`,
    `Contesto della tesi:\n${context.slice(0, 12000)}`,
    'Rispondi solo con JSON: {"good":["…"],"missing":["…"],"better":"…"}',
  ].join("\n\n");
}

export function parseFeedback(raw: unknown): Feedback {
  const o = (raw ?? {}) as Record<string, unknown>;
  const strs = (v: unknown) => (Array.isArray(v) ? v : []).filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim().slice(0, 300)).slice(0, 6);
  return { good: strs(o.good), missing: strs(o.missing), better: typeof o.better === "string" ? o.better.trim().slice(0, 2000) : "" };
}
