// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { parseDocx, W_NS, M_NS, type DocxDeps } from "../src/core/docx";
import { outline, chaptersOf, assignComments } from "../src/core/sections";

const deps: DocxDeps = {
  loadZip: (d) => JSZip.loadAsync(d) as never,
  parseXml: (x) => new DOMParser().parseFromString(x, "application/xml"),
};

const p = (text: string, style?: string, extra = "") =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}${extra}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

async function makeDocx(opts: { body: string; styles?: string; comments?: string; media?: boolean }): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`);
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${W_NS}" xmlns:m="${M_NS}"><w:body>${opts.body}</w:body></w:document>`);
  if (opts.styles) zip.file("word/styles.xml", `<?xml version="1.0"?><w:styles xmlns:w="${W_NS}">${opts.styles}</w:styles>`);
  if (opts.comments) zip.file("word/comments.xml", `<?xml version="1.0"?><w:comments xmlns:w="${W_NS}">${opts.comments}</w:comments>`);
  if (opts.media) zip.file("word/media/image1.png", new Uint8Array([1, 2, 3]));
  return zip.generateAsync({ type: "uint8array" });
}

// Stili come li scrive Word in italiano: id "Titolo1", nome "heading 1" oppure "Titolo 1"
const STYLES = `
  <w:style w:styleId="Titolo1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
  <w:style w:styleId="Titolo2"><w:name w:val="Titolo 2"/></w:style>
  <w:style w:styleId="MioTitolo"><w:name w:val="Mio titolo"/><w:basedOn w:val="Titolo1"/></w:style>
  <w:style w:styleId="Normale"><w:name w:val="Normal"/></w:style>`;

describe("parseDocx", () => {
  it("riconosce le intestazioni da livello di struttura, nome e stile ereditato", async () => {
    const buf = await makeDocx({
      styles: STYLES,
      body: p("Frontespizio") + p("Introduzione", "Titolo1") + p("Testo introduttivo di prova.", "Normale") + p("Obiettivi", "Titolo2") + p("Primo obiettivo.") + p("Metodo", "MioTitolo") + p("Descrizione del metodo."),
    });
    const doc = await parseDocx(buf, deps);
    expect(doc.blocks.filter((b) => b.kind === "heading").map((b) => [b.text, (b as { level: number }).level])).toEqual([["Introduzione", 1], ["Obiettivi", 2], ["Metodo", 1]]);
    const o = outline(doc.blocks);
    expect(chaptersOf(o).map((c) => [c.title, c.words])).toEqual([["Introduzione", 6], ["Metodo", 3]]);
    expect(o.preambleWords).toBe(1);
  });

  it("senza styles.xml usa l'id dello stile (Heading1/Titolo1)", async () => {
    const buf = await makeDocx({ body: p("Capitolo uno", "Heading1") + p("testo") });
    const doc = await parseDocx(buf, deps);
    expect(doc.blocks[0]).toEqual({ kind: "heading", level: 1, text: "Capitolo uno" });
  });

  it("legge i commenti con autore e paragrafo di ancoraggio", async () => {
    const anchored = `<w:p><w:commentRangeStart w:id="7"/><w:r><w:t>Il fattore di carico vale 0,18.</w:t></w:r><w:commentRangeEnd w:id="7"/><w:r><w:commentReference w:id="7"/></w:r></w:p>`;
    const buf = await makeDocx({
      styles: STYLES,
      body: p("Risultati", "Titolo1") + anchored,
      comments: `<w:comment w:id="7" w:author="Prof. Relatore" w:date="2026-11-20T10:00:00Z"><w:p><w:r><w:t>Da dove viene questo valore?</w:t></w:r></w:p></w:comment>`,
    });
    const doc = await parseDocx(buf, deps);
    expect(doc.comments).toHaveLength(1);
    expect(doc.comments[0]).toMatchObject({ id: "docx-7", author: "Prof. Relatore", text: "Da dove viene questo valore?", blockIndex: 1, quote: "Il fattore di carico vale 0,18." });
    const o = outline(doc.blocks);
    expect(assignComments(doc.blocks, o, doc.comments)[0].sectionKey).toBe("risultati");
  });

  it("include le equazioni OMML nel testo, ignora il testo cancellato e conta le statistiche", async () => {
    const eq = `<w:p><w:r><w:t xml:space="preserve">Vale </w:t></w:r><m:oMath><m:r><m:t>E=P·t</m:t></m:r></m:oMath><w:del><w:r><w:delText>vecchio</w:delText></w:r></w:del><w:ins><w:r><w:t xml:space="preserve"> nuovo</w:t></w:r></w:ins></w:p>`;
    const buf = await makeDocx({ body: eq, media: true });
    const doc = await parseDocx(buf, deps);
    expect(doc.blocks[0].text).toBe("Vale E=P·t nuovo");
    expect(doc.stats).toMatchObject({ equations: 1, insertions: 1, deletions: 1, images: 1 });
  });

  it("rifiuta un file che non è un .docx", async () => {
    const zip = new JSZip();
    zip.file("altro.txt", "ciao");
    await expect(parseDocx(await zip.generateAsync({ type: "uint8array" }), deps)).rejects.toThrow(/\.docx/);
  });
});
