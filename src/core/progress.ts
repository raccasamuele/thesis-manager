/**
 * Avanzamento con una checklist pesata e trasparente (PLAN §6): niente punteggi dell'IA.
 * Ogni voce ha un peso e un valore 0–1; le voci non applicabili (per esempio senza obiettivo di
 * parole) escono dal calcolo invece di contare zero.
 */
export type ChapterStatus = "todo" | "draft" | "writing" | "review" | "supervisor" | "done";

export const STATUS_ORDER: ChapterStatus[] = ["todo", "draft", "writing", "review", "supervisor", "done"];

export interface ChapterInput {
  status: ChapterStatus;
  words: number;
  targetWords?: number | null;
  objectives?: Array<{ done: boolean }>;
  /** Il relatore ha rivisto il capitolo (stato «Dal relatore» superato o segnato a mano). */
  supervisorReviewed?: boolean;
  /** Commenti del relatore ancora aperti nel documento. */
  openComments?: number;
}

export interface ProgressItem {
  id: "words" | "objectives" | "status" | "supervisor" | "comments";
  label: string;
  weight: number;
  value: number; // 0–1
  detail: string;
}

export const WEIGHTS = { words: 35, objectives: 25, status: 20, supervisor: 10, comments: 10 } as const;

const STATUS_VALUE: Record<ChapterStatus, number> = { todo: 0, draft: 0.15, writing: 0.45, review: 0.7, supervisor: 0.85, done: 1 };
const STATUS_LABEL: Record<ChapterStatus, string> = { todo: "Da iniziare", draft: "Scaletta", writing: "In scrittura", review: "In revisione", supervisor: "Dal relatore", done: "Completato" };

const clamp = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

export function chapterChecklist(c: ChapterInput): ProgressItem[] {
  const items: ProgressItem[] = [];
  if (c.targetWords && c.targetWords > 0) {
    items.push({ id: "words", label: "Parole rispetto all'obiettivo", weight: WEIGHTS.words, value: clamp(c.words / c.targetWords), detail: `${c.words}/${c.targetWords}` });
  }
  if (c.objectives && c.objectives.length) {
    const done = c.objectives.filter((o) => o.done).length;
    items.push({ id: "objectives", label: "Obiettivi coperti", weight: WEIGHTS.objectives, value: done / c.objectives.length, detail: `${done}/${c.objectives.length}` });
  }
  items.push({ id: "status", label: "Stato del capitolo", weight: WEIGHTS.status, value: STATUS_VALUE[c.status], detail: STATUS_LABEL[c.status] });
  const reviewed = c.supervisorReviewed ?? (c.status === "done");
  items.push({ id: "supervisor", label: "Rivisto dal relatore", weight: WEIGHTS.supervisor, value: reviewed ? 1 : 0, detail: reviewed ? "sì" : "no" });
  if (c.openComments != null) {
    items.push({ id: "comments", label: "Commenti del relatore chiusi", weight: WEIGHTS.comments, value: c.openComments === 0 ? 1 : 0, detail: c.openComments === 0 ? "nessuno aperto" : `${c.openComments} aperti` });
  }
  return items;
}

export function scoreOf(items: ProgressItem[]): number {
  const w = items.reduce((a, i) => a + i.weight, 0);
  return w ? items.reduce((a, i) => a + i.weight * i.value, 0) / w : 0;
}

export function chapterProgress(c: ChapterInput): number {
  return scoreOf(chapterChecklist(c));
}

/**
 * Avanzamento complessivo: media dei capitoli pesata sull'obiettivo di parole di ciascuno
 * (un capitolo da 6.000 parole conta tre volte uno da 2.000); senza obiettivi, media semplice.
 */
export function thesisProgress(chapters: ChapterInput[]): number {
  if (!chapters.length) return 0;
  const withTarget = chapters.every((c) => c.targetWords && c.targetWords > 0);
  let num = 0;
  let den = 0;
  for (const c of chapters) {
    const w = withTarget ? (c.targetWords as number) : 1;
    num += w * chapterProgress(c);
    den += w;
  }
  return den ? num / den : 0;
}

/** Riepilogo per il riquadro «Avanzamento»: conteggi grezzi, mai percentuali inventate. */
export function thesisTotals(chapters: ChapterInput[]) {
  const obj = chapters.flatMap((c) => c.objectives ?? []);
  return {
    objectivesDone: obj.filter((o) => o.done).length,
    objectivesTotal: obj.length,
    words: chapters.reduce((a, c) => a + c.words, 0),
    targetWords: chapters.reduce((a, c) => a + (c.targetWords ?? 0), 0),
    reviewed: chapters.filter((c) => c.supervisorReviewed ?? c.status === "done").length,
    chapters: chapters.length,
    openComments: chapters.reduce((a, c) => a + (c.openComments ?? 0), 0),
  };
}
