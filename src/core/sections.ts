import type { Block, DocComment } from "./doc";
import { countWords, cyrb53, normalizeParagraph, slug } from "./text";

export interface Section {
  /** Chiave stabile ricavata dal titolo (unica nel documento). */
  key: string;
  level: number;
  title: string;
  /** Parole dei paragrafi della sezione, escluse le sottosezioni. */
  ownWords: number;
  /** Parole della sezione con tutte le sottosezioni. */
  words: number;
  /** Indici dei blocchi da `start` (intestazione) a `end` escluso, sottosezioni comprese. */
  start: number;
  end: number;
  parentKey: string | null;
}

export interface Outline {
  /** Livello di intestazione usato per i capitoli (il più alto presente, di solito 1). */
  chapterLevel: number;
  sections: Section[];
  /** Parole prima della prima intestazione (frontespizio, indice…). */
  preambleWords: number;
  totalWords: number;
}

/**
 * Struttura del documento dalle intestazioni fino a `maxDepth` livelli sotto quello dei capitoli.
 * Le chiavi sono slug dei titoli, rese uniche con un suffisso (-2, -3) in caso di doppioni.
 */
export function outline(blocks: Block[], maxDepth = 3): Outline {
  const levels = blocks.filter((b) => b.kind === "heading").map((b) => (b as { level: number }).level);
  const chapterLevel = levels.length ? Math.min(...levels) : 1;
  const maxLevel = chapterLevel + maxDepth - 1;
  const sections: Section[] = [];
  const stack: Section[] = [];
  const used = new Map<string, number>();
  let preambleWords = 0;
  let total = 0;
  blocks.forEach((b, i) => {
    if (b.kind === "heading" && b.level <= maxLevel) {
      while (stack.length && stack[stack.length - 1].level >= b.level) stack.pop()!.end = i;
      const base = slug(b.text);
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      const s: Section = { key: n > 1 ? `${base}-${n}` : base, level: b.level, title: b.text, ownWords: 0, words: 0, start: i, end: blocks.length, parentKey: stack.length ? stack[stack.length - 1].key : null };
      sections.push(s);
      stack.push(s);
      return;
    }
    const w = countWords(b.text);
    total += w;
    if (!stack.length) { preambleWords += w; return; }
    stack[stack.length - 1].ownWords += w;
    for (const s of stack) s.words += w;
  });
  return { chapterLevel, sections, preambleWords, totalWords: total };
}

export function chaptersOf(o: Outline): Section[] {
  return o.sections.filter((s) => s.level === o.chapterLevel);
}

/** Sezione più interna che contiene il blocco `index`. */
export function sectionAt(o: Outline, index: number): Section | null {
  let best: Section | null = null;
  for (const s of o.sections) if (index >= s.start && index < s.end && (!best || s.level > best.level)) best = s;
  return best;
}

/** Associa ogni commento alla sezione più interna: per indice del blocco se noto, altrimenti cercando il testo citato. */
export function assignComments(blocks: Block[], o: Outline, comments: DocComment[]): Array<DocComment & { sectionKey: string | null }> {
  const norm = (s: string) => normalizeParagraph(s).toLowerCase();
  const texts = blocks.map((b) => norm(b.text));
  return comments.map((c) => {
    let idx = c.blockIndex;
    if (idx == null && c.quote) {
      const q = norm(c.quote).slice(0, 160);
      if (q) idx = texts.findIndex((t) => t.includes(q));
      if (idx != null && idx < 0) idx = undefined;
    }
    const s = idx != null ? sectionAt(o, idx) : null;
    return { ...c, sectionKey: s ? s.key : null };
  });
}

/** Impronta di ogni paragrafo con la sezione a cui appartiene. */
export function paragraphPrints(blocks: Block[], o: Outline): Array<{ h: string; s: string | null; w: number }> {
  const out: Array<{ h: string; s: string | null; w: number }> = [];
  blocks.forEach((b, i) => {
    if (b.kind !== "para") return;
    const s = sectionAt(o, i);
    out.push({ h: cyrb53(normalizeParagraph(b.text)), s: s ? s.key : null, w: countWords(b.text) });
  });
  return out;
}
