/**
 * Impronte e differenze tra due letture dello stesso documento (PLAN §4, T03).
 * Un paragrafo modificato risulta come uno "rimosso" più uno "aggiunto": è ciò che serve per
 * sapere cosa rileggere, senza confrontare il testo parola per parola.
 */
export interface Print {
  h: string; // hash del paragrafo
  s: string | null; // chiave della sezione
  w: number; // parole
}

export interface SectionDelta {
  added: number;
  removed: number;
  wordsAdded: number;
  wordsRemoved: number;
}

export interface PrintDiff {
  added: number;
  removed: number;
  unchanged: number;
  wordsDelta: number;
  bySection: Record<string, SectionDelta>;
  /** Indici (nella lettura nuova) dei paragrafi nuovi o modificati. */
  addedIndexes: number[];
}

/** Confronto come multinsiemi: due paragrafi identici contano due volte. */
export function diffPrints(before: Print[], after: Print[]): PrintDiff {
  const pool = new Map<string, number>();
  for (const p of before) pool.set(p.h, (pool.get(p.h) ?? 0) + 1);
  const bySection: Record<string, SectionDelta> = {};
  const sec = (k: string | null) => (bySection[k ?? ""] ??= { added: 0, removed: 0, wordsAdded: 0, wordsRemoved: 0 });
  let unchanged = 0;
  const addedIndexes: number[] = [];
  after.forEach((p, i) => {
    const n = pool.get(p.h) ?? 0;
    if (n > 0) { pool.set(p.h, n - 1); unchanged++; return; }
    addedIndexes.push(i);
    const d = sec(p.s);
    d.added++;
    d.wordsAdded += p.w;
  });
  let removed = 0;
  const left = new Map(pool);
  for (const p of before) {
    const n = left.get(p.h) ?? 0;
    if (n <= 0) continue;
    left.set(p.h, n - 1);
    removed++;
    const d = sec(p.s);
    d.removed++;
    d.wordsRemoved += p.w;
  }
  const words = (xs: Print[]) => xs.reduce((a, p) => a + p.w, 0);
  return { added: addedIndexes.length, removed, unchanged, wordsDelta: words(after) - words(before), bySection, addedIndexes };
}

/** Il documento è da rileggere? Se `modifiedTime` non è cambiato no (risparmia una chiamata). */
export function needsRead(prevModified: string | null | undefined, currentModified: string | null | undefined): boolean {
  if (!prevModified || !currentModified) return true;
  return prevModified !== currentModified;
}
