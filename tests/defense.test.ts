import { describe, it, expect } from "vitest";
import { presentationPlan, fmtClock, speechStats, questionsPrompt, parseQuestions, feedbackPrompt, parseFeedback } from "../src/core/defense";

describe("discussione", () => {
  it("divide i minuti della presentazione", () => {
    const p = presentationPlan([{ title: "A", words: 3000 }, { title: "B", words: 6000 }, { title: "C", words: 1000 }], 15);
    expect(p.map((s) => s.minutes)).toEqual([1.5, 3.5, 7.5, 1, 1.5]);
    expect(p.reduce((a, s) => a + s.minutes, 0)).toBe(15);
    const short = presentationPlan([{ title: "A", words: 0 }], 5);
    expect(short.reduce((a, s) => a + s.minutes, 0)).toBe(5);
    expect(fmtClock(75)).toBe("1:15");
    expect(fmtClock(-5)).toBe("-0:05");
  });
  it("statistiche della risposta", () => {
    const s = speechStats("Allora, cioè, il modello praticamente usa cioè un rendimento costante, diciamo.", 20);
    expect(s.words).toBe(11);
    expect(s.wpm).toBe(33);
    expect(s.fillers[0]).toEqual(["cioè", 2]);
    expect(s.fillerTotal).toBe(5);
    expect(s.notes.some((n) => n.includes("molto breve"))).toBe(true);
    expect(s.notes.some((n) => n.includes("intercalari"))).toBe(true);
    expect(speechStats("", 0).wpm).toBeNull();
  });
  it("domande e commento letti in modo tollerante", () => {
    const p = questionsPrompt({ title: "T", chapters: [{ n: 1, title: "Intro", outline: "1.1 Contesto" }], weak: ["Rendimento costante"], glossary: ["CER"] }, ["Perché il 18%?"]);
    expect(p).toContain("Punti deboli già noti");
    expect(p).toContain("- Perché il 18%?");
    const q = parseQuestions({ questions: [{ text: "Perché un rendimento costante?", area: "metodo", why: "è un'ipotesi forte", chapter: 1 }, { text: "x" }, { text: "Quali sono i limiti del modello?", area: "boh" }] }, [{ id: "c1", n: 1 }]);
    expect(q).toEqual([{ text: "Perché un rendimento costante?", area: "metodo", why: "è un'ipotesi forte", chapterId: "c1" }, { text: "Quali sono i limiti del modello?", area: "contesto", why: "", chapterId: null }]);
    expect(feedbackPrompt("D", "R", "C", speechStats("R", 5))).toContain("[DATO MANCANTE");
    expect(parseFeedback({ good: ["chiaro"], missing: [2], better: "Meglio così." })).toEqual({ good: ["chiaro"], missing: [], better: "Meglio così." });
  });
});
