import type { DocComment } from "./doc";

/**
 * Commenti dal testo di `read_file_content` con `includeComments: true`. Il connettore li inserisce
 * nel testo «con una mappa verso le discussioni», in un formato non documentato e soggetto a
 * cambiare: qui si riconoscono le forme più probabili e, se nessuna corrisponde, si restituisce un
 * elenco vuoto (la Diagnostica mostra un estratto per capire il formato).
 * Forme riconosciute:
 *  1. JSON in coda con un array `comments` o `threads` (campi author/content/quotedText…);
 *  2. righe del tipo «[Comment 3 by Nome]: testo» / «Commento di Nome: testo»;
 *  3. marcatori in linea «[a]» con legenda finale «[a] Nome: testo».
 */
export function parseGdocComments(text: string): DocComment[] {
  return fromJson(text) ?? fromLines(text) ?? fromFootnotes(text) ?? [];
}

function fromJson(text: string): DocComment[] | null {
  const i = text.search(/\{\s*"(comments|threads|commentThreads)"\s*:/);
  if (i < 0) return null;
  const j = text.lastIndexOf("}");
  try {
    const obj = JSON.parse(text.slice(i, j + 1)) as Record<string, unknown>;
    const arr = (obj.comments ?? obj.threads ?? obj.commentThreads) as unknown[];
    if (!Array.isArray(arr)) return null;
    return arr.map((c, k) => {
      const o = c as Record<string, unknown>;
      const author = (o.author as { displayName?: string } | string | undefined) ?? "";
      return {
        id: String(o.id ?? `gc-${k}`),
        author: typeof author === "string" ? author || "Sconosciuto" : author.displayName || "Sconosciuto",
        text: String(o.content ?? o.text ?? o.body ?? ""),
        quote: typeof o.quotedText === "string" ? o.quotedText : typeof (o.quotedFileContent as { value?: string })?.value === "string" ? (o.quotedFileContent as { value: string }).value : typeof o.anchorText === "string" ? o.anchorText : undefined,
        date: typeof o.createdTime === "string" ? o.createdTime : undefined,
        resolved: o.resolved === true,
        replies: Array.isArray(o.replies) ? o.replies.length : undefined,
      };
    });
  } catch {
    return null;
  }
}

function fromLines(text: string): DocComment[] | null {
  const re = /^\s*\[?(?:comment|commento)\s*#?(\w+)?\s*(?:by|di|da)\s+([^\]:\n]+?)\]?\s*:\s*(.+)$/gim;
  const out: DocComment[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ id: `gc-${m[1] ?? out.length}`, author: m[2].trim(), text: m[3].trim() });
  return out.length ? out : null;
}

function fromFootnotes(text: string): DocComment[] | null {
  const legend = /^\s*\[([a-z]{1,3})\]\s*([^:\n]{2,60}):\s*(.+)$/gim;
  const out: DocComment[] = [];
  let m: RegExpExecArray | null;
  while ((m = legend.exec(text))) {
    const tag = m[1];
    // testo citato: la frase che precede il marcatore nel corpo
    const marker = new RegExp(`([^\\n.]{0,160})\\[${tag}\\](?!\\s*[^:\\n]{2,60}:)`, "i").exec(text);
    out.push({ id: `gc-${tag}`, author: m[2].trim(), text: m[3].trim(), quote: marker ? marker[1].trim() : undefined });
  }
  return out.length ? out : null;
}

/** Toglie dal testo i marcatori dei commenti, per non contarli come parole. */
export function stripCommentMarkers(text: string): string {
  return text.replace(/\[[a-z]{1,3}\]/g, "");
}
