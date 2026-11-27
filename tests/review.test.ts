import { describe, it, expect } from "vitest";
import {
  paragraphsOf, outlineOf, selectForReview, batches, updateMemo, reviewPrompt, parseFindings, newFindings, findingKey,
  transition, isStale, filterFindings, sortFindings, countFindings, quoteIn, effectiveKinds, type Finding,
} from "../src/core/review";
import type { TextBlock } from "../src/core/chapterText";

const blocks: TextBlock[] = [
  { k: "h", l: 2, t: "2.1 Il modello" },
  { k: "p", t: "Il rendimento  dell’impianto è pari al 18%." },
  { k: "p", t: "La potenza installata e di 6 kW." },
  { k: "h", l: 3, t: "2.1.1 Ipotesi" },
  { k: "p", t: "Si assume irraggiamento costante." },
  { k: "p", t: " " },
];

describe("revisione: paragrafi e incrementale", () => {
  const paras = paragraphsOf(blocks, "Capitolo 2");
  it("estrae i paragrafi con la sezione e salta quelli vuoti", () => {
    expect(paras.map((p) => [p.i, p.section])).toEqual([[1, "2.1 Il modello"], [2, "2.1 Il modello"], [4, "2.1.1 Ipotesi"]]);
    expect(paras[0].t).toBe("Il rendimento dell’impianto è pari al 18%.");
    expect(outlineOf(blocks)).toBe("- 2.1 Il modello\n  - 2.1.1 Ipotesi");
  });
  it("rivede solo i paragrafi nuovi o cambiati per i tipi scelti", () => {
    const memo = updateMemo(null, paras.slice(0, 2), ["linguistica"], paras, "t", 1);
    expect(selectForReview(paras, memo, ["linguistica"], false).map((p) => p.i)).toEqual([4]);
    expect(selectForReview(paras, memo, ["tecnica"], false)).toHaveLength(3);
    expect(selectForReview(paras, memo, ["linguistica"], true)).toHaveLength(3);
    // un paragrafo modificato cambia impronta e torna da rivedere; quello sparito esce dalla memoria
    const edited = paragraphsOf([...blocks.slice(0, 2), { k: "p", t: "La potenza installata è di 6 kW." }], "");
    expect(selectForReview(edited, memo, ["linguistica"], false).map((p) => p.t)).toEqual(["La potenza installata è di 6 kW."]);
    const m2 = updateMemo(memo, [], ["linguistica"], edited, "t2", 1);
    expect(m2.byKind.linguistica).toEqual([edited[0].h]);
  });
  it("divide in lotti sotto la soglia", () => {
    expect(batches(paras, 80).map((b) => b.length)).toEqual([1, 2]);
    expect(batches(paras, 10).map((b) => b.length)).toEqual([1, 1, 1]);
  });
  it("le linee guida si rivedono solo se scritte e finiscono nelle istruzioni", () => {
    expect(effectiveKinds(["linguistica", "lineeguida"], " ")).toEqual(["linguistica"]);
    const p = reviewPrompt({ thesisTitle: "T", chapterTitle: "C", outline: "", objectives: ["o1"], guidelines: "Usa la terza persona", kinds: ["lineeguida"], paras, sources: [{ id: "x", cite: "Rossi 2020" }], maxFindings: 10 });
    expect(p).toContain("Usa la terza persona");
    expect(p).toContain("[P2] (sezione: 2.1 Il modello)");
    expect(p).toContain("S1: Rossi 2020");
  });
});

describe("revisione: risposta di Claude", () => {
  const paras = paragraphsOf(blocks, "Capitolo 2");
  it("verifica il passaggio alla lettera, tollerando spazi e apostrofi", () => {
    expect(quoteIn("rendimento dell'impianto", paras[0].t)).toBe(true);
    expect(quoteIn("rendimento del sistema", paras[0].t)).toBe(false);
  });
  it("tiene le segnalazioni valide, sposta l'ancora se il passaggio è altrove e traduce le fonti", () => {
    const raw = { findings: [
      { p: "P2", kind: "linguistica", severity: "alta", quote: "installata e di", title: "Accento", problem: "«e» al posto di «è»", why: "errore", proposal: "installata è di", sources: [] },
      { p: "P1", kind: "tecnica", severity: "boh", quote: "irraggiamento costante", problem: "ipotesi forte", proposal: "null", sources: ["S1", "S9"] },
      { p: "P1", kind: "linguistica", quote: "frase inventata", problem: "x" },
      { p: "P99", kind: "linguistica", quote: "assente", problem: "x" },
      { p: "P2", kind: "struttura", quote: "potenza", problem: "tipo non richiesto" },
      { p: "P1", kind: "linguistica", quote: "", problem: "senza passaggio" },
    ] };
    const out = parseFindings(raw, paras, ["linguistica", "tecnica"], [{ id: "src1" }]);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ verified: true, severity: "alta", proposal: "installata è di" });
    expect(out[0].para.i).toBe(2);
    expect(out[1]).toMatchObject({ verified: true, severity: "media", proposal: null, sourceIds: ["src1"] });
    expect(out[1].para.i).toBe(4);
    expect(out[2]).toMatchObject({ verified: false });
    expect(out[2].para.i).toBe(1);
  });
  it("non ripropone una segnalazione già nota, anche se rifiutata", () => {
    const parsed = parseFindings({ findings: [{ p: "P2", kind: "linguistica", quote: "installata e di", problem: "x" }] }, paras, ["linguistica"], []);
    const key = findingKey("linguistica", paras[1].h, "installata  e di");
    expect(newFindings(parsed, "c1", new Set([key]), "t", 1)).toHaveLength(0);
    const fresh = newFindings([...parsed, ...parsed], "c1", new Set(), "t", 1);
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toMatchObject({ chapterId: "c1", status: "open", paraIndex: 2, section: "2.1 Il modello" });
  });
});

describe("revisione: stati e filtri", () => {
  const base = (over: Partial<Finding>): { id: string; data: Finding } => ({ id: over.title ?? "x", data: {
    schemaVersion: 1, chapterId: "c1", kind: "linguistica", severity: "media", quote: "q", verified: true, paraHash: "h1", paraIndex: 1, section: "s",
    title: "t", problem: "p", why: "", proposal: null, sourceIds: [], status: "open", history: [], key: "k", runAt: "t", updatedAt: "t", ...over,
  } });
  it("registra lo storico dei cambi di stato", () => {
    const f = base({}).data;
    const a = transition(f, "accepted", "t1");
    const r = transition(a, "resolved", "t2", "corretto nel doc");
    expect(r.history).toEqual([{ at: "t1", status: "accepted" }, { at: "t2", status: "resolved", note: "corretto nel doc" }]);
    expect(transition(r, "resolved", "t3")).toBe(r);
  });
  it("segnala il paragrafo cambiato", () => {
    expect(isStale({ paraHash: "h1" }, new Set(["h2"]))).toBe(true);
    expect(isStale({ paraHash: "h2" }, new Set(["h2"]))).toBe(false);
  });
  it("filtra, ordina e conta", () => {
    const list = [
      base({ title: "a", severity: "bassa" }),
      base({ title: "b", severity: "alta", chapterId: "c2" }),
      base({ title: "c", severity: "alta", status: "rejected" }),
      base({ title: "d", severity: "alta", status: "accepted", kind: "tecnica", problem: "unità di misura" }),
    ];
    expect(filterFindings(list, { status: "active" }).map((x) => x.id)).toEqual(["a", "b", "d"]);
    expect(filterFindings(list, { q: "UNITA" }).map((x) => x.id)).toEqual(["d"]);
    expect(filterFindings(list, { chapterId: "c2" }).map((x) => x.id)).toEqual(["b"]);
    const order = (id: string) => (id === "c1" ? 0 : 1);
    expect(sortFindings(list, order).map((x) => x.id)).toEqual(["b", "a", "d", "c"]);
    expect(countFindings(list)).toEqual({ open: 2, openHigh: 1, accepted: 1, resolved: 0, rejected: 1 });
  });
});
