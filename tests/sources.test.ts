import { describe, it, expect } from "vitest";
import { normalizeDoi, findDoi, parseCrossref, parseOpenAlexList, abstractFromInverted, jsonFromPageText, chunkPages, pagesForPrompt, verifyQuote, searchPages, citeKeys, toBibtex, toRis, shortCite, parseCard, compareRows, toCsv, filterSources, emptyPages, type Source } from "../src/core/sources";
import { parseProposal, backwardPlan, outlineMarkdown } from "../src/core/startPlan";

const src = (p: Partial<Source>): Source => ({
  schemaVersion: 1, title: "Energy communities in Italy", authors: ["Mario Rossi", "Anna Bianchi", "Luca Verdi"], year: 2021, venue: "Energy Policy", doi: "10.1016/j.enpol.2021.112345", url: null, type: "article", abstract: "", origin: "crossref",
  openalexId: null, citedBy: null, oaUrl: null, file: null, pageCount: null, pageChunks: 0, pagesHash: null, emptyPages: [], transcribed: [], status: "toread", chapterIds: [], tags: [], notes: "", card: null, error: null, createdAt: "", updatedAt: "", ...p,
});

describe("DOI", () => {
  it("normalizza", () => {
    expect(normalizeDoi("https://doi.org/10.1016/J.ENPOL.2021.112345.")).toBe("10.1016/j.enpol.2021.112345");
    expect(normalizeDoi("nessuno")).toBeNull();
  });
  it("trova il DOI nelle prime pagine", () => {
    expect(findDoi(["Titolo", "Received ... DOI: 10.3390/en14123456 Copyright"])).toBe("10.3390/en14123456");
    expect(findDoi(["niente"], 1)).toBeNull();
  });
});

describe("registri", () => {
  it("Crossref", () => {
    const m = parseCrossref({ message: { title: ["Una <i>prova</i>"], author: [{ given: "Mario", family: "Rossi" }], issued: { "date-parts": [[2020, 5]] }, "container-title": ["Energy"], DOI: "10.1234/ABC", type: "journal-article", "is-referenced-by-count": 12 } });
    expect(m).toMatchObject({ title: "Una prova", authors: ["Mario Rossi"], year: 2020, venue: "Energy", doi: "10.1234/abc", type: "article", citedBy: 12, url: "https://doi.org/10.1234/abc" });
    expect(parseCrossref({})).toBeNull();
  });
  it("OpenAlex e abstract invertito", () => {
    expect(abstractFromInverted({ ciao: [0], mondo: [1, 3], bel: [2] })).toBe("ciao mondo bel mondo");
    const r = parseOpenAlexList({ meta: { count: 42 }, results: [{ id: "https://openalex.org/W1", doi: "https://doi.org/10.5555/x", display_name: "T", publication_year: 2019, type: "article", authorships: [{ author: { display_name: "A B" } }], primary_location: { source: { display_name: "J" } }, open_access: { oa_url: "https://x.org/a.pdf" }, cited_by_count: 3 }] });
    expect(r.total).toBe(42);
    expect(r.results[0]).toMatchObject({ openalexId: "W1", doi: "10.5555/x", authors: ["A B"], venue: "J", oaUrl: "https://x.org/a.pdf" });
  });
  it("JSON dal testo della pagina", () => {
    expect(jsonFromPageText("Title: x\nURL: y\n---\n{\"a\":{\"b\":1}}\n")).toEqual({ a: { b: 1 } });
    expect(() => jsonFromPageText("vuoto")).toThrow();
  });
});

describe("pagine", () => {
  it("blocchi sotto il limite", () => {
    const pages = Array.from({ length: 10 }, () => "x".repeat(50_000));
    const ch = chunkPages(pages, 180_000);
    expect(ch.flat().length).toBe(10);
    expect(ch.every((c) => c.join("").length < 180_000)).toBe(true);
  });
  it("testo per Claude con numeri di pagina", () => {
    const r = pagesForPrompt(["uno", "due", "tre"], 30);
    expect(r.text).toContain("[p. 1]");
    expect(r.range).toEqual([1, 2]);
  });
  it("pagine vuote", () => expect(emptyPages(["testo ".repeat(10), " ", "x"])).toEqual([2, 3]));
});

describe("verifica delle citazioni", () => {
  const pages = ["Introduzione generale al tema.", "Le comunità energetiche rinnovabili riducono i costi dell'energia per i membri del 20%.", "Una frase con un'interru-\nzione di riga e “virgolette” curve dentro il testo."];
  it("sulla pagina giusta", () => expect(verifyQuote("le comunità energetiche rinnovabili riducono i costi", pages, 2)).toEqual({ check: "ok", foundPage: 2 }));
  it("su un'altra pagina", () => expect(verifyQuote("Le comunità energetiche rinnovabili riducono i costi", pages, 1)).toEqual({ check: "moved", foundPage: 2 }));
  it("non trovata", () => expect(verifyQuote("le comunità energetiche aumentano sempre i costi", pages, 2).check).toBe("no"));
  it("trattini a fine riga, virgolette e puntini", () => {
    expect(verifyQuote('un\'interruzione di riga e "virgolette" curve', pages, 3).check).toBe("ok");
    expect(verifyQuote("Le comunità energetiche … per i membri del 20%", pages, 2).check).toBe("ok");
  });
  it("troppo corta", () => expect(verifyQuote("tema", pages, 1).check).toBe("no"));
  it("scheda con citazioni verificate", () => {
    const c = parseCard({ summary: "S", method: "", quotes: [{ text: "Le comunità energetiche rinnovabili riducono i costi", page: 2, why: "w" }, { text: "frase inventata che non compare nel testo", page: 1 }], year: 2021, authors: ["X"] }, pages, [1, 3], "t");
    expect(c.summary).toBe("S");
    expect(c.method).toBeNull();
    expect(c.quotes.map((q) => q.check)).toEqual(["ok", "no"]);
    expect(c.meta).toEqual({ title: null, authors: ["X"], year: 2021 });
  });
});

describe("ricerca e filtri", () => {
  it("cerca le pagine pertinenti", () => {
    const r = searchPages(["il fotovoltaico produce", "accumulo e batterie per l'accumulo", "niente"], "quanto accumulo serve alle batterie?");
    expect(r[0].page).toBe(2);
    expect(r.length).toBe(1);
  });
  it("filtra", () => {
    const list = [{ id: "a", data: src({ status: "read", chapterIds: ["c1"] }) }, { id: "b", data: src({ title: "Heat pumps", status: "toread" }) }];
    expect(filterSources(list, { status: "read" }).map((x) => x.id)).toEqual(["a"]);
    expect(filterSources(list, { chapterId: "none" }).map((x) => x.id)).toEqual(["b"]);
    expect(filterSources(list, { q: "heat" }).map((x) => x.id)).toEqual(["b"]);
    expect(filterSources(list, { q: "rossi 2021" }).length).toBe(2);
  });
});

describe("esportazione", () => {
  it("citazione breve", () => {
    expect(shortCite(src({}))).toBe("Rossi et al., 2021");
    expect(shortCite(src({ authors: ["Mario Rossi"], year: null }))).toBe("Rossi, s.d.");
  });
  it("chiavi uniche", () => expect(citeKeys([src({}), src({})])).toEqual(["rossi2021energy", "rossi2021energya"]));
  it("BibTeX e RIS", () => {
    const b = toBibtex([src({ title: "Costi & benefici_{x}" })]);
    expect(b).toContain("@article{rossi2021costi,");
    expect(b).toContain("title = {{Costi \\& benefici\\_x}}");
    expect(b).toContain("author = {Mario Rossi and Anna Bianchi and Luca Verdi}");
    expect(b).toContain("journal = {Energy Policy}");
    const r = toRis([src({})]);
    expect(r).toContain("TY  - JOUR\r\n");
    expect(r).toContain("DO  - 10.1016/j.enpol.2021.112345");
    expect(r.trim().endsWith("ER  -")).toBe(true);
  });
  it("confronto e CSV", () => {
    const rows = compareRows([src({ card: { summary: null, question: null, method: "Simulazione", data: null, results: "x; y", limits: null, relevance: null, quotes: [], unreadablePages: [], pagesRead: null, at: "" } })], ["method", "results"]);
    expect(rows).toEqual([["Rossi et al., 2021", "Simulazione", "x; y"]]);
    expect(toCsv(rows)).toBe('Rossi et al., 2021;Simulazione;"x; y"\r\n');
  });
});

describe("avvio della tesi", () => {
  it("proposta tollerante", () => {
    const p = parseProposal({ chapters: [{ title: "Introduzione", weight: 9, objectives: ["a", 3] }, { title: "" }], queries: ["energy community"], questions: "no" });
    expect(p.chapters).toEqual([{ title: "Introduzione", objectives: ["a"], sections: [], weight: 5 }]);
    expect(p.queries).toEqual(["energy community"]);
    expect(p.questions).toEqual([]);
  });
  it("piano a ritroso", () => {
    const ch = [{ title: "Introduzione", objectives: [], sections: [], weight: 1 }, { title: "Modello", objectives: [], sections: [], weight: 4 }, { title: "Conclusioni", objectives: [], sections: [], weight: 1 }];
    const r = backwardPlan(ch, "2026-01-01", "2026-05-01");
    expect(r.warning).toBeNull();
    const drafts = r.tasks.filter((t) => t.phase === "stesura").map((t) => t.title);
    expect(drafts).toEqual(["Prima stesura: Modello", "Prima stesura: Conclusioni", "Prima stesura: Introduzione"]);
    const dues = r.tasks.map((t) => t.due);
    expect([...dues].sort()).toEqual(dues);
    expect(dues[dues.length - 1] < "2026-05-01").toBe(true);
    expect(backwardPlan(ch, "2026-05-02", "2026-05-01").warning).toMatch(/passata/);
    expect(backwardPlan(ch, "2026-04-15", "2026-05-01").warning).toMatch(/16 giorni/);
  });
  it("indice in Markdown", () => {
    expect(outlineMarkdown("T", [{ title: "Modello", objectives: ["o"], sections: ["Dati"], weight: 3 }])).toBe("# T\n\n## 1. Modello\n\n- Obiettivo: o\n\n### 1.1 Dati\n");
  });
});
