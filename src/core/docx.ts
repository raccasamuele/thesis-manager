import type { Block, DocComment, SourceDoc } from "./doc";
import { normalizeParagraph } from "./text";

/**
 * Lettore .docx (portato dallo spike, T12/T13). Nessuna dipendenza inclusa: JSZip arriva da cdnjs
 * e DOMParser dal browser; nei test si passano le stesse interfacce da jsdom e dal pacchetto npm.
 * Legge testo, intestazioni (dal livello di struttura degli stili, quindi anche «Titolo 1»),
 * commenti con il paragrafo a cui sono ancorati, equazioni, note e revisioni tracciate.
 */
export const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const M_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math";

export interface ZipLike {
  file(path: string): { async(type: "string"): Promise<string> } | null;
  files: Record<string, unknown>;
}
export interface DocxDeps {
  loadZip: (data: ArrayBuffer | Uint8Array) => Promise<ZipLike>;
  parseXml: (xml: string) => Document;
}

const wAttr = (n: Element, name: string): string | null => n.getAttributeNS(W_NS, name) ?? n.getAttribute("w:" + name);
function wChild(n: Element, local: string): Element | null {
  for (const c of Array.from(n.children)) if (c.namespaceURI === W_NS && c.localName === local) return c;
  return null;
}
/** Testo di un paragrafo: w:t, più tabulazioni e a capo come spazi; equazioni OMML come testo. */
function paraText(p: Element): string {
  let s = "";
  const walk = (n: Element) => {
    for (const c of Array.from(n.children)) {
      if (c.namespaceURI === W_NS) {
        if (c.localName === "t") s += c.textContent ?? "";
        else if (c.localName === "tab" || c.localName === "br") s += " ";
        else if (c.localName === "del" || c.localName === "delText") continue; // testo cancellato con revisioni
        else walk(c);
      } else if (c.namespaceURI === M_NS) {
        if (c.localName === "t") s += c.textContent ?? "";
        else walk(c);
      } else walk(c);
    }
  };
  walk(p);
  return s;
}

const HEADING_NAME = /^(heading|titolo|überschrift|titre|título)\s*(\d)$/i;

export async function parseDocx(data: ArrayBuffer | Uint8Array, deps: DocxDeps): Promise<SourceDoc> {
  const zip = await deps.loadZip(data);
  const rd = async (p: string) => { const f = zip.file(p); return f ? f.async("string") : null; };
  const xml = (s: string | null) => (s ? deps.parseXml(s) : null);
  const doc = xml(await rd("word/document.xml"));
  if (!doc || !doc.getElementsByTagNameNS(W_NS, "body")[0]) throw new Error("Il file non sembra un documento Word (.docx): manca word/document.xml.");
  const styles = xml(await rd("word/styles.xml"));

  const info: Record<string, { name: string; basedOn: string | null; ol: number | null }> = {};
  if (styles) for (const st of Array.from(styles.getElementsByTagNameNS(W_NS, "style"))) {
    const sid = wAttr(st, "styleId");
    if (!sid) continue;
    const nm = wChild(st, "name");
    const based = wChild(st, "basedOn");
    const ppr = wChild(st, "pPr");
    const ol = ppr && wChild(ppr, "outlineLvl");
    info[sid] = { name: (nm && wAttr(nm, "val")) || sid, basedOn: based ? wAttr(based, "val") : null, ol: ol ? Number(wAttr(ol, "val")) : null };
  }
  const levelOf = (sid: string | null, d = 0): number | null => {
    if (!sid) return null;
    const s = info[sid];
    if (!s || d > 6) { const m = sid.match(HEADING_NAME); return m ? Number(m[2]) - 1 : null; }
    if (s.ol != null && s.ol < 9) return s.ol;
    const m = s.name.match(HEADING_NAME) || sid.match(HEADING_NAME);
    if (m) return Number(m[2]) - 1;
    return s.basedOn ? levelOf(s.basedOn, d + 1) : null;
  };

  const body = doc.getElementsByTagNameNS(W_NS, "body")[0];
  const blocks: Block[] = [];
  const anchor = new Map<string, number>(); // id commento → indice blocco
  for (const p of Array.from(body.getElementsByTagNameNS(W_NS, "p"))) {
    const ppr = wChild(p, "pPr");
    let lvl: number | null = null;
    if (ppr) {
      const dol = wChild(ppr, "outlineLvl");
      const ps = wChild(ppr, "pStyle");
      if (dol) lvl = Number(wAttr(dol, "val"));
      else if (ps) lvl = levelOf(wAttr(ps, "val"));
    }
    const text = normalizeParagraph(paraText(p));
    const marks = [...Array.from(p.getElementsByTagNameNS(W_NS, "commentRangeStart")), ...Array.from(p.getElementsByTagNameNS(W_NS, "commentReference"))];
    if (!text) {
      // un commento su un paragrafo vuoto si ancora al blocco successivo
      for (const m of marks) { const id = wAttr(m, "id"); if (id && !anchor.has(id)) anchor.set(id, blocks.length); }
      continue;
    }
    for (const m of marks) { const id = wAttr(m, "id"); if (id && !anchor.has(id)) anchor.set(id, blocks.length); }
    if (lvl != null && lvl < 9) blocks.push({ kind: "heading", level: lvl + 1, text });
    else blocks.push({ kind: "para", text });
  }

  const comDoc = xml(await rd("word/comments.xml"));
  const comments: DocComment[] = comDoc
    ? Array.from(comDoc.getElementsByTagNameNS(W_NS, "comment")).map((c) => {
        const id = wAttr(c, "id") ?? "";
        const text = Array.from(c.getElementsByTagNameNS(W_NS, "p")).map(paraText).map(normalizeParagraph).filter(Boolean).join("\n");
        const bi = anchor.get(id);
        return { id: `docx-${id}`, author: wAttr(c, "author") || "Sconosciuto", text, date: wAttr(c, "date") ?? undefined, blockIndex: bi, quote: bi != null ? blocks[bi]?.text.slice(0, 200) : undefined };
      })
    : [];

  const fnDoc = xml(await rd("word/footnotes.xml"));
  const footnotes = fnDoc ? Array.from(fnDoc.getElementsByTagNameNS(W_NS, "footnote")).filter((f) => { const t = wAttr(f, "type"); return !t || t === "normal"; }).length : 0;
  return {
    blocks,
    comments,
    stats: {
      equations: doc.getElementsByTagNameNS(M_NS, "oMath").length,
      footnotes,
      insertions: doc.getElementsByTagNameNS(W_NS, "ins").length,
      deletions: doc.getElementsByTagNameNS(W_NS, "del").length,
      images: Object.keys(zip.files).filter((n) => n.startsWith("word/media/") && !n.endsWith("/")).length,
    },
  };
}
