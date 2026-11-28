import type { Block } from "./doc";
import { normalizeParagraph } from "./text";

/**
 * Markdown (export di Google Docs) → blocchi. Le intestazioni "#…" diventano heading; i titoli
 * esportati in grassetto ("# **Titolo**") vengono ripuliti. Il resto si divide in paragrafi su righe
 * vuote; ogni voce di elenco e ogni riga di tabella conta come un paragrafo a sé.
 */
export function markdownToBlocks(md: string): Block[] {
  const out: Block[] = [];
  let buf: string[] = [];
  let inFence = false;
  const flush = () => {
    const t = normalizeParagraph(stripInline(buf.join(" ")));
    if (t) out.push({ kind: "para", text: t });
    buf = [];
  };
  for (const raw of String(md).split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, "");
    if (/^\s*(```|~~~)/.test(line)) { flush(); inFence = !inFence; continue; }
    if (inFence) { buf.push(line); continue; }
    const hm = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (hm) {
      flush();
      const text = normalizeParagraph(stripInline(hm[2]));
      if (text) out.push({ kind: "heading", level: hm[1].length, text });
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line) || /^\s*\|/.test(line)) {
      flush();
      if (/^\s*\|?\s*:?-{3,}/.test(line)) continue; // separatore di tabella
      buf.push(line.replace(/^\s*([-*+]|\d+[.)])\s+/, "").replace(/\|/g, " "));
      flush();
      continue;
    }
    if (/^\s*([-*_]\s*){3,}$/.test(line)) { flush(); continue; } // linea orizzontale
    buf.push(line.replace(/^\s*>\s?/, ""));
  }
  flush();
  return out;
}

/** Toglie la sintassi in linea: enfasi, codice, link e immagini (resta il testo), escape. */
export function stripInline(s: string): string {
  return String(s)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\^?[^\]]*\]/g, (m) => (m.startsWith("[^") ? "" : m.slice(1, -1)))
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(\S(?:.*?\S)?)\1/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\\([\\`*_{}\[\]()#+\-.!|>~])/g, "$1")
    .replace(/<[^>]+>/g, " ");
}
