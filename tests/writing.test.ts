import { describe, it, expect } from "vitest";
import { placeholders, splitPlaceholders, wordDiff, writingPrompt, parseWriting, parseClaims, claimCounts, aiLogMarkdown } from "../src/core/writing";
import { paragraphsOf } from "../src/core/review";

const ctx = { thesisTitle: "T", chapterTitle: "Metodo", objectives: [], outline: "", sources: [{ cite: "Rossi 2020", summary: "rendimento dei moduli" }] };

describe("scrittura assistita", () => {
  it("conta e separa i segnaposto", () => {
    const t = "Il costo è [DATO MANCANTE: €/kWh] secondo [FONTE?] e [FONTE?].";
    expect(placeholders(t)).toEqual({ data: 1, source: 2 });
    expect(splitPlaceholders(t).filter((x) => x.ph).map((x) => x.t)).toEqual(["[DATO MANCANTE: €/kWh]", "[FONTE?]", "[FONTE?]"]);
    expect(splitPlaceholders("niente").length).toBe(1);
  });
  it("differenza parola per parola", () => {
    const d = wordDiff("La potenza e di 6 kW.", "La potenza è di 6 kW.");
    expect(d).toEqual([{ op: "=", t: "La potenza " }, { op: "-", t: "e" }, { op: "+", t: "è" }, { op: "=", t: " di 6 kW." }]);
    expect(wordDiff("", "nuovo")).toEqual([{ op: "+", t: "nuovo" }]);
  });
  it("istruzioni con regole anti-invenzione e risposta letta in modo tollerante", () => {
    const p = writingPrompt("migliora", "testo mio", ctx);
    expect(p).toContain("Non inventare mai dati");
    expect(p).toContain("Testo dello studente:\ntesto mio");
    expect(p).toContain("- Rossi 2020: rendimento dei moduli");
    expect(parseWriting({ text: " ok ", notes: ["a", 3, ""] })).toEqual({ text: "ok", notes: ["a"] });
    expect(parseWriting("solo testo").text).toBe("solo testo");
  });
});

describe("mappa affermazioni ↔ fonti", () => {
  const paras = paragraphsOf([{ k: "p", t: "Il rendimento medio dei moduli è del 21%." }, { k: "p", t: "Le CER riducono i costi in bolletta." }], "");
  const check = (_id: string, ev: string) => (ev.includes("21") ? "ok" as const : "no" as const);
  it("verifica l'affermazione nel testo e declassa le fonti senza passaggio ritrovato", () => {
    const raw = { claims: [
      { p: "P0", claim: "rendimento medio dei moduli è del 21%", support: "fonte", source: "S1", evidence: "efficiency of 21%", page: 4 },
      { p: "P1", claim: "Le CER riducono i costi in bolletta", support: "fonte", source: "S1", evidence: "savings", page: 2 },
      { p: "P1", claim: "frase che non esiste nel testo", support: "manca", source: null },
      { p: "P0", claim: "rendimento medio dei moduli è del 21%", support: "fonte", source: "S1" },
      { p: "P1", claim: "Le CER riducono i costi", support: "fonte", source: "S9" },
    ] };
    const out = parseClaims(raw, paras, ["src1"], check);
    expect(out).toHaveLength(4);
    expect(out[0]).toMatchObject({ verified: true, support: "fonte", sourceId: "src1", page: 4, evidenceCheck: "ok" });
    expect(out.find((c) => c.text.startsWith("Le CER riducono i costi in"))).toMatchObject({ support: "verificare", evidenceCheck: "no" });
    expect(out.find((c) => c.text === "Le CER riducono i costi")).toMatchObject({ support: "manca", sourceId: null });
    expect(out.find((c) => c.text.startsWith("frase"))).toMatchObject({ verified: false });
    expect(claimCounts(out)).toEqual({ fonte: 1, verificare: 1, manca: 2 });
  });
  it("registro dell'IA in Markdown", () => {
    const md = aiLogMarkdown([{ at: "2026-11-27T10:00:00Z", kind: "scrittura", what: "Bozza | 2.1", tier: "default", inChars: 1, outChars: 900 }], { scrittura: "Scrittura assistita" }, "Tesi X");
    expect(md).toContain("| 2026-11-27 10:00 | Scrittura assistita | Bozza / 2.1 | default | 900 |");
  });
});
