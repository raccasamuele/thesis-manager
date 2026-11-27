import { describe, it, expect } from "vitest";
import { markdownToBlocks } from "../src/core/markdown";
import { outline, chaptersOf, assignComments, paragraphPrints } from "../src/core/sections";
import { countWords, slug } from "../src/core/text";

const MD = `Università degli Studi
Tesi di laurea triennale

# **1. Introduzione**

Le comunità energetiche rinnovabili (CER) sono un modello di *autoconsumo* diffuso.

Questo lavoro ne studia il dimensionamento.

## 1.1 Obiettivi

- Stimare l'energia condivisa
- Valutare l'incentivo

# **2. Quadro normativo**

Il D.Lgs. 199/2021 recepisce la direttiva [RED II](https://example.org).

### 2.0.1 Dettaglio

| Voce | Valore |
|---|---|
| Tariffa | 110 €/MWh |

# 2. Quadro normativo

Doppione voluto.
`;

describe("markdownToBlocks", () => {
  const blocks = markdownToBlocks(MD);
  it("ripulisce il grassetto dei titoli esportati da Google Docs", () => {
    expect(blocks.filter((b) => b.kind === "heading").map((b) => b.text)).toEqual(["1. Introduzione", "1.1 Obiettivi", "2. Quadro normativo", "2.0.1 Dettaglio", "2. Quadro normativo"]);
  });
  it("toglie enfasi e link lasciando il testo", () => {
    expect(blocks.some((b) => b.text.includes("modello di autoconsumo diffuso"))).toBe(true);
    expect(blocks.some((b) => b.text.includes("direttiva RED II."))).toBe(true);
  });
  it("tratta ogni voce di elenco e riga di tabella come paragrafo e salta i separatori", () => {
    expect(blocks.filter((b) => b.text.startsWith("Stimare") || b.text.startsWith("Valutare"))).toHaveLength(2);
    expect(blocks.some((b) => /---/.test(b.text))).toBe(false);
    expect(blocks.some((b) => b.text.includes("Tariffa 110 €/MWh"))).toBe(true);
  });
});

describe("outline", () => {
  const blocks = markdownToBlocks(MD);
  const o = outline(blocks);
  it("usa il livello più alto come capitoli e conta il preambolo a parte", () => {
    expect(o.chapterLevel).toBe(1);
    expect(chaptersOf(o).map((c) => c.title)).toEqual(["1. Introduzione", "2. Quadro normativo", "2. Quadro normativo"]);
    expect(o.preambleWords).toBe(countWords("Università degli Studi Tesi di laurea triennale"));
  });
  it("somma le parole delle sottosezioni nel capitolo", () => {
    const intro = o.sections.find((s) => s.key === "introduzione")!;
    const sub = o.sections.find((s) => s.key === "obiettivi")!;
    expect(sub.parentKey).toBe("introduzione");
    expect(intro.words).toBe(intro.ownWords + sub.words);
  });
  it("rende uniche le chiavi dei titoli doppi", () => {
    expect(chaptersOf(o).map((c) => c.key)).toEqual(["introduzione", "quadro-normativo", "quadro-normativo-2"]);
  });
  it("totale = preambolo + parole dei capitoli", () => {
    const sum = chaptersOf(o).reduce((a, c) => a + c.words, 0);
    expect(o.totalWords).toBe(o.preambleWords + sum);
  });
  it("con documento senza intestazioni tutto è preambolo", () => {
    const o2 = outline(markdownToBlocks("Solo testo.\n\nAltro testo."));
    expect(o2.sections).toHaveLength(0);
    expect(o2.preambleWords).toBe(4);
  });
  it("capitoli di livello 2 se il documento non usa il livello 1", () => {
    const o3 = outline(markdownToBlocks("## A\n\ntesto\n\n### A.1\n\naltro\n\n## B\n\nfine"));
    expect(o3.chapterLevel).toBe(2);
    expect(chaptersOf(o3).map((c) => c.title)).toEqual(["A", "B"]);
  });
});

describe("commenti e impronte", () => {
  const blocks = markdownToBlocks(MD);
  const o = outline(blocks);
  it("associa i commenti alla sezione più interna per testo citato", () => {
    const r = assignComments(blocks, o, [
      { id: "a", author: "Relatore", text: "Citare la fonte", quote: "Stimare l'energia condivisa" },
      { id: "b", author: "Relatore", text: "?", quote: "testo che non esiste" },
      { id: "c", author: "Relatore", text: "ok", blockIndex: blocks.findIndex((b) => b.text.startsWith("Il D.Lgs.")) },
    ]);
    expect(r.map((c) => c.sectionKey)).toEqual(["obiettivi", null, "quadro-normativo"]);
  });
  it("impronte dei soli paragrafi, con la sezione", () => {
    const p = paragraphPrints(blocks, o);
    expect(p.length).toBe(blocks.filter((b) => b.kind === "para").length);
    expect(p[0].s).toBeNull();
    expect(p.every((x) => /^[0-9a-f]{14}$/.test(x.h))).toBe(true);
  });
});

describe("slug", () => {
  it("toglie numerazione e accenti", () => {
    expect(slug("Capitolo 3 – Modello di simulazione")).toBe("modello-di-simulazione");
    expect(slug("2.1. Perché le CER")).toBe("perche-le-cer");
    expect(slug("IV) Risultati")).toBe("risultati");
  });
});
