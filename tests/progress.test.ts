import { describe, it, expect } from "vitest";
import { chapterChecklist, chapterProgress, thesisProgress, thesisTotals, scoreOf } from "../src/core/progress";

describe("avanzamento del capitolo", () => {
  it("capitolo vuoto da iniziare = 0", () => {
    expect(chapterProgress({ status: "todo", words: 0, targetWords: 2000 })).toBe(0);
  });
  it("capitolo completato e rivisto = 1", () => {
    expect(chapterProgress({ status: "done", words: 2500, targetWords: 2000, objectives: [{ done: true }], openComments: 0 })).toBe(1);
  });
  it("le voci non applicabili escono dal calcolo", () => {
    const items = chapterChecklist({ status: "writing", words: 1000 });
    expect(items.map((i) => i.id)).toEqual(["status", "supervisor"]);
  });
  it("le parole oltre l'obiettivo non superano il 100%", () => {
    const items = chapterChecklist({ status: "todo", words: 9000, targetWords: 3000 });
    expect(items.find((i) => i.id === "words")!.value).toBe(1);
  });
  it("calcolo pesato trasparente", () => {
    // parole 50% (35) + obiettivi 1/2 (25) + stato in scrittura 0,45 (20) + relatore 0 (10)
    const p = chapterProgress({ status: "writing", words: 1000, targetWords: 2000, objectives: [{ done: true }, { done: false }] });
    expect(p).toBeCloseTo((35 * 0.5 + 25 * 0.5 + 20 * 0.45) / 90, 10);
  });
  it("scoreOf di una lista vuota = 0", () => {
    expect(scoreOf([])).toBe(0);
  });
});

describe("avanzamento della tesi", () => {
  const chapters = [
    { status: "done" as const, words: 2000, targetWords: 2000, supervisorReviewed: true },
    { status: "todo" as const, words: 0, targetWords: 6000 },
  ];
  it("pesa i capitoli sull'obiettivo di parole", () => {
    expect(thesisProgress(chapters)).toBeCloseTo(0.25, 10);
  });
  it("senza obiettivi usa la media semplice", () => {
    expect(thesisProgress([{ status: "done", words: 1, supervisorReviewed: true }, { status: "todo", words: 0 }])).toBeCloseTo(0.5, 10);
  });
  it("nessun capitolo = 0", () => {
    expect(thesisProgress([])).toBe(0);
  });
  it("totali grezzi", () => {
    expect(thesisTotals(chapters)).toMatchObject({ words: 2000, targetWords: 8000, reviewed: 1, chapters: 2 });
  });
});
