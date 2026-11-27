/**
 * Testo di ogni capitolo in sola lettura, per mostrarlo nell'app accanto ai commenti.
 * Compatto (h = intestazione, p = paragrafo) e tagliato sotto i 200 KB per stare nei limiti del db.
 */
import type { Block, DocComment } from "./doc";
import type { Outline } from "./sections";
import { chaptersOf } from "./sections";
import { normalizeParagraph, cyrb53 } from "./text";

export interface TextBlock {
  k: "h" | "p";
  /** Livello relativo al capitolo (2 = sezione, 3 = sottosezione). */
  l?: number;
  t: string;
  /** Indici dei commenti (nell'elenco del capitolo) ancorati a questo blocco. */
  c?: number[];
}
export interface ChapterText {
  blocks: TextBlock[];
  truncated: boolean;
  hash: string;
}

export const MAX_TEXT_BYTES = 200_000;

/** `comments` sono i commenti del capitolo, nello stesso ordine con cui sono salvati sul capitolo. */
export function chapterTexts(blocks: Block[], o: Outline, commentsByChapter: Map<string, DocComment[]>, maxBytes = MAX_TEXT_BYTES): Map<string, ChapterText> {
  const out = new Map<string, ChapterText>();
  const enc = new TextEncoder();
  const norm = (s: string) => normalizeParagraph(s).toLowerCase();
  for (const ch of chaptersOf(o)) {
    const list: TextBlock[] = [];
    let bytes = 0;
    let truncated = false;
    for (let i = ch.start + 1; i < ch.end; i++) {
      const b = blocks[i];
      const tb: TextBlock = b.kind === "heading" ? { k: "h", l: b.level - o.chapterLevel + 1, t: b.text } : { k: "p", t: b.text };
      bytes += enc.encode(tb.t).length + 12;
      if (bytes > maxBytes) { truncated = true; break; }
      list.push(tb);
    }
    // commenti: ancorati per indice di blocco, altrimenti cercando il testo citato
    const cms = commentsByChapter.get(ch.key) ?? [];
    cms.forEach((c, ci) => {
      let idx = c.blockIndex != null ? c.blockIndex - (ch.start + 1) : -1;
      if ((idx < 0 || idx >= list.length) && c.quote) {
        const q = norm(c.quote).slice(0, 120);
        idx = q ? list.findIndex((b) => norm(b.t).includes(q)) : -1;
      }
      if (idx >= 0 && idx < list.length) (list[idx].c ??= []).push(ci);
    });
    out.set(ch.key, { blocks: list, truncated, hash: cyrb53(JSON.stringify(list)) });
  }
  return out;
}
