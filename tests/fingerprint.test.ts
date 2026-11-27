import { describe, it, expect } from "vitest";
import { diffPrints, needsRead, type Print } from "../src/core/fingerprint";
import { cyrb53, normalizeParagraph } from "../src/core/text";

const P = (text: string, s: string | null = "cap1"): Print => ({ h: cyrb53(normalizeParagraph(text)), s, w: text.split(" ").length });

describe("diffPrints", () => {
  const before = [P("uno due tre"), P("quattro cinque"), P("sei", "cap2")];
  it("nessuna differenza tra letture uguali", () => {
    const d = diffPrints(before, before);
    expect(d).toMatchObject({ added: 0, removed: 0, unchanged: 3, wordsDelta: 0 });
  });
  it("una modifica = un rimosso + un aggiunto nella sua sezione", () => {
    const after = [P("uno due tre"), P("quattro cinque sette"), P("sei", "cap2")];
    const d = diffPrints(before, after);
    expect(d).toMatchObject({ added: 1, removed: 1, unchanged: 2, wordsDelta: 1, addedIndexes: [1] });
    expect(d.bySection.cap1).toEqual({ added: 1, removed: 1, wordsAdded: 3, wordsRemoved: 2 });
    expect(d.bySection.cap2).toBeUndefined();
  });
  it("gli spazi non contano come modifica", () => {
    const d = diffPrints(before, [P("uno   due tre "), P("quattro cinque"), P("sei", "cap2")]);
    expect(d.added).toBe(0);
  });
  it("conta i doppioni come multinsieme", () => {
    const d = diffPrints([P("x"), P("x")], [P("x")]);
    expect(d).toMatchObject({ removed: 1, unchanged: 1, added: 0 });
  });
  it("lo spostamento di un paragrafo non è una modifica", () => {
    const d = diffPrints(before, [before[2], before[0], before[1]]);
    expect(d.added + d.removed).toBe(0);
  });
});

describe("needsRead", () => {
  it("rilegge solo se modifiedTime cambia o manca", () => {
    expect(needsRead("2026-11-01T10:00:00Z", "2026-11-01T10:00:00Z")).toBe(false);
    expect(needsRead("2026-11-01T10:00:00Z", "2026-11-02T10:00:00Z")).toBe(true);
    expect(needsRead(null, "2026-11-02T10:00:00Z")).toBe(true);
    expect(needsRead("x", undefined)).toBe(true);
  });
});

describe("cyrb53", () => {
  it("è stabile e sensibile al contenuto", () => {
    expect(cyrb53("tesi")).toBe(cyrb53("tesi"));
    expect(cyrb53("tesi")).not.toBe(cyrb53("Tesi"));
  });
});
