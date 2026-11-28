import { describe, it, expect } from "vitest";
import { parseUnit, checkFormula, fmtDim, sameDim } from "../src/core/units";
import { scanUnits, unitIssues, glossaryIssues, symbolsIn, glossaryMarkdown, parseGlossary, glossaryPrompt, type GlossaryEntry } from "../src/core/glossary";

const e = (symbol: string, unit: string, meaning = "x", kind: GlossaryEntry["kind"] = "simbolo"): GlossaryEntry => ({ schemaVersion: 1, symbol, meaning, unit, kind, chapterIds: [], origin: "manuale", createdAt: "", updatedAt: "" });

describe("unità", () => {
  it("riconosce unità composte, prefissi ed esponenti", () => {
    expect(parseUnit("kWh")!.factor).toBeCloseTo(3.6e6);
    expect(sameDim(parseUnit("kWh")!.dim, parseUnit("J")!.dim)).toBe(true);
    expect(sameDim(parseUnit("kW·h")!.dim, parseUnit("MJ")!.dim)).toBe(true);
    expect(fmtDim(parseUnit("W/(m²·K)")!.dim)).toBe("kg·s⁻³·K⁻¹");
    expect(fmtDim(parseUnit("m s^-2")!.dim)).toBe("m·s⁻²");
    expect(fmtDim(parseUnit("m2")!.dim)).toBe("m²");
    expect(fmtDim(parseUnit("€/kWh")!.dim)).toBe("kg⁻¹·m⁻²·s²·€");
    expect(parseUnit("%")!.factor).toBe(0.01);
    expect(parseUnit("mm")!.factor).toBeCloseTo(1e-3);
    expect(parseUnit("min")!.factor).toBe(60);
    expect(parseUnit("hPa")!.factor).toBe(100);
    expect(parseUnit("pippo")).toBeNull();
    expect(parseUnit("kW/")).toBeNull();
  });
  it("controlla le dimensioni delle formule", () => {
    const u = { E: "kWh", P: "kW", t: "h", η: "", A: "m²", G: "W/m²", v: "m/s", x: "m" };
    expect(checkFormula("E = P · t", u).ok).toBe(true);
    expect(checkFormula("P = η A G", u).ok).toBe(true);
    const bad = checkFormula("E = P / t", u);
    expect(bad.ok).toBe(false);
    expect(bad.issues[0]).toContain("I due membri non hanno la stessa dimensione");
    expect(checkFormula("E = P t + v", u).issues.some((i) => i.startsWith("Somma o differenza"))).toBe(true);
    expect(checkFormula("x = v t exp(-t)", u).issues.some((i) => i.includes("exp deve essere adimensionale"))).toBe(true);
    expect(checkFormula("E = P t^2 / t", u).ok).toBe(true);
    expect(checkFormula("E = Q t", u).issues[0]).toContain("«Q» non è nel glossario");
    expect(checkFormula("E P t", u).issues).toContain("Manca il segno uguale: scrivi la formula come «grandezza = espressione».");
    expect(checkFormula("v = sqrt(x^2) / t", u).ok).toBe(true);
  });
});

describe("glossario", () => {
  it("trova le grandezze nel testo e i problemi di scrittura", () => {
    const hits = scanUnits("Potenza di 200 kW e 260 MWh, da 3 a 5 moduli, 200kW, 15 %.");
    expect(hits.map((h) => h.unit)).toEqual(["kW", "MWh", "kW", "%"]);
    const iss = unitIssues([
      { id: "c1", text: "Il sistema da 6 kw produce 7000 kWh all'anno. Costo 0,2 €/kWh." },
      { id: "c2", text: "Consumo di 3000 kW·h, 3200 kWh, 2500 kWh e 12kW." },
    ]);
    expect(iss.find((i) => i.kind === "scrittura")?.suggestion).toBe("Scrivi «kW».");
    expect(iss.find((i) => i.kind === "spazio")?.text).toBe("12kW");
    expect(iss.find((i) => i.kind === "incoerenza")?.text).toBe("kW·h");
  });
  it("problemi del glossario, simboli nel testo ed esportazione", () => {
    const g = [e("P", "kW", "potenza"), e("P", "Pa", "pressione"), e("v", "km/hh"), e("E", "kwh"), e("CER", "", "comunità energetica rinnovabile", "sigla")];
    const iss = glossaryIssues(g).map((i) => i.text);
    expect(iss.some((t) => t.includes("indica grandezze diverse"))).toBe(true);
    expect(iss.some((t) => t.includes("non riconosciuta: «km/hh»"))).toBe(true);
    expect(iss.some((t) => t.includes("scrivi «kWh»"))).toBe(true);
    expect(symbolsIn("La potenza P e la CER.", g).map((x) => x.symbol)).toEqual(["P", "P", "CER"]);
    expect(symbolsIn("Potenza", [e("P", "kW")])).toEqual([]);
    const md = glossaryMarkdown([e("P", "kW", "potenza"), e("CER", "", "comunità", "sigla")]);
    expect(md).toContain("| P | potenza | kW |");
    expect(md).toContain("## Sigle");
  });
  it("proposta di Claude verificata nel testo", () => {
    const chapters = [{ id: "c1", n: 1, text: "La CER ha potenza P pari a 200 kW." }];
    expect(glossaryPrompt([{ n: 1, title: "Intro", text: "x" }], ["P"])).toContain("Già nel glossario (non ripeterli): P.");
    const r = parseGlossary({ entries: [{ symbol: "P", meaning: "potenza", unit: "kW", kind: "simbolo", chapter: 1 }, { symbol: "CER", meaning: "comunità energetica", unit: "", kind: "sigla", chapter: 1 }, { symbol: "Q", meaning: "calore", unit: "J" }, { symbol: "", meaning: "x" }] }, chapters, new Set(["P"]));
    expect(r.map((x) => [x.symbol, x.inText, x.chapterId])).toEqual([["CER", true, "c1"], ["Q", false, null]]);
  });
});
