import { describe, it, expect } from "vitest";
import { markdownToBlocks } from "../src/core/markdown";
import { outline } from "../src/core/sections";
import { chapterTexts } from "../src/core/chapterText";

const md = "Frontespizio\n\n# Introduzione\n\nPrimo paragrafo.\n\n## Contesto\n\nSecondo paragrafo con la direttiva RED II.\n\n# Metodo\n\nTerzo.\n";

describe("testo dei capitoli", () => {
  const blocks = markdownToBlocks(md);
  const o = outline(blocks);
  it("divide il testo per capitolo, senza il titolo del capitolo e senza il frontespizio", () => {
    const t = chapterTexts(blocks, o, new Map());
    expect(t.get("introduzione")!.blocks).toEqual([{ k: "p", t: "Primo paragrafo." }, { k: "h", l: 2, t: "Contesto" }, { k: "p", t: "Secondo paragrafo con la direttiva RED II." }]);
    expect(t.get("metodo")!.blocks).toEqual([{ k: "p", t: "Terzo." }]);
  });
  it("ancora i commenti al paragrafo citato", () => {
    const t = chapterTexts(blocks, o, new Map([["introduzione", [{ id: "a", author: "R", text: "Citare la fonte", quote: "direttiva RED II" }]]]));
    expect(t.get("introduzione")!.blocks[2].c).toEqual([0]);
  });
  it("taglia i capitoli troppo lunghi e lo dice", () => {
    const long = "# A\n\n" + Array.from({ length: 50 }, (_, i) => `Paragrafo ${i} ` + "parola ".repeat(30)).join("\n\n");
    const b = markdownToBlocks(long);
    const t = chapterTexts(b, outline(b), new Map(), 2000).get("a")!;
    expect(t.truncated).toBe(true);
    expect(t.blocks.length).toBeLessThan(50);
  });
  it("l'impronta cambia solo se cambia il testo", () => {
    const a = chapterTexts(blocks, o, new Map()).get("metodo")!.hash;
    const b2 = markdownToBlocks(md.replace("Terzo.", "Terzo, rivisto."));
    expect(chapterTexts(b2, outline(b2), new Map()).get("metodo")!.hash).not.toBe(a);
    expect(chapterTexts(b2, outline(b2), new Map()).get("introduzione")!.hash).toBe(chapterTexts(blocks, o, new Map()).get("introduzione")!.hash);
  });
});
