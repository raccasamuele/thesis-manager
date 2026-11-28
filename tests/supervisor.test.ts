import { describe, it, expect } from "vitest";
import { splitMeetings, briefingFacts, briefingPrompt, parsePoints, briefingMarkdown, notesPrompt, parseNotes, openActions, sharedStatus, type Meeting, type BriefingInput } from "../src/core/supervisor";

const meeting = (when: string, over: Partial<Meeting> = {}): Meeting => ({
  schemaVersion: 1, when, title: "Incontro", mode: "presenza", topics: [], notes: "", decisions: [], actions: [], briefing: null, createdAt: "", updatedAt: "", ...over,
});

const base: BriefingInput = {
  today: "2026-11-27", since: "2026-11-10", deadline: "2027-03-01",
  wordsByDay: { "2026-11-01": 8000, "2026-11-09": 9000, "2026-11-20": 11000 }, totalWords: 12500,
  chapters: [{ n: 1, title: "Intro", status: "Bozza", words: 3000, target: 4000, openComments: 2 }, { n: 2, title: "Metodo", status: "Bozza", words: 9500, target: null, openComments: 1 }],
  tasksDoneSince: ["Leggere Rossi"], tasksOpen: [{ title: "Grafico", due: "2026-11-20", priority: 2 }, { title: "Futuro", due: "2027-01-01", priority: 1 }],
  findings: { open: 4, openHigh: 1, resolvedSince: 3 }, openActions: [{ text: "Rifare tabella", from: "2026-11-10" }], sourcesAddedSince: 1, daysToDeadline: 94,
};

describe("relatore", () => {
  it("separa incontri futuri e passati", () => {
    const list = [{ data: meeting("2026-11-10T10:00") }, { data: meeting("2026-12-05") }, { data: meeting("2026-11-27T15:00") }, { data: meeting("2026-10-01") }];
    const { upcoming, past } = splitMeetings(list, "2026-11-27");
    expect(upcoming.map((m) => m.data.when)).toEqual(["2026-11-27T15:00", "2026-12-05"]);
    expect(past.map((m) => m.data.when)).toEqual(["2026-11-10T10:00", "2026-10-01"]);
  });
  it("fatti del briefing calcolati dal codice", () => {
    const f = briefingFacts(base);
    expect(f[0]).toBe("Mancano 94 giorni alla consegna.");
    expect(f).toContain("Dall'ultimo incontro (10 nov) hai scritto 3.500 parole: ora sono 12.500.");
    expect(f).toContain("Capitoli: 2 bozza.");
    expect(f).toContain("Restano aperti 3 commenti del relatore nel documento.");
    expect(f.some((x) => x.startsWith("Attività in ritardo: Grafico"))).toBe(true);
    expect(f.some((x) => x.includes("Futuro"))).toBe(false);
    expect(f).toContain("Revisione: 4 segnalazioni da valutare, di cui 1 gravi; 3 risolte dall'ultimo incontro.");
    expect(f).toContain("1 fonte nuova in biblioteca dall'ultimo incontro.");
    const first = briefingFacts({ ...base, since: null, wordsByDay: {}, daysToDeadline: null, findings: { open: 0, openHigh: 0, resolvedSince: 0 }, sourcesAddedSince: 0, openActions: [], tasksDoneSince: [] });
    expect(first[0]).toBe("La tesi conta 12.500 parole.");
  });
  it("prompt e risposta dei punti", () => {
    const p = briefingPrompt(["Fatto A"], ["Dubbio sul metodo"], "Tesi X", base.chapters);
    expect(p).toContain("- Fatto A");
    expect(p).toContain("Dubbio sul metodo");
    expect(p).toContain("Non inventare");
    expect(parsePoints({ points: ["Chiedere della tabella", 3, "ok", "  Seconda domanda  "] })).toEqual(["Chiedere della tabella", "Seconda domanda"]);
    expect(parsePoints(null)).toEqual([]);
  });
  it("briefing in Markdown", () => {
    const md = briefingMarkdown({ when: "2026-12-05T10:00", title: "", topics: ["Metodo"], briefing: { facts: ["F1"], points: ["P1"], at: "", claudeAt: null } }, "Tesi X");
    expect(md).toContain("# Briefing · Incontro con il relatore · 2026-12-05 10:00");
    expect(md).toContain("- F1");
    expect(md).toContain("## Punti proposti da Claude\n- P1");
    expect(md).not.toMatch(/\n\n\n/);
  });
  it("appunti disordinati → decisioni e azioni", () => {
    const chapters = [{ id: "c1", n: 1, title: "Intro" }, { id: "c2", n: 2, title: "Metodo" }];
    expect(notesPrompt("rifare cap 2", chapters, "2026-11-27")).toContain("2. Metodo");
    const r = parseNotes({ decisions: ["Taglio il cap. 3", ""], actions: [{ text: "Rifare la tabella", chapter: 2, due: "2026-12-10" }, { text: "Leggere", chapter: 9, due: "presto" }, { text: "" }, "x"], questions: ["Serve un'appendice?"] }, chapters);
    expect(r.decisions).toEqual(["Taglio il cap. 3"]);
    expect(r.actions).toEqual([{ text: "Rifare la tabella", chapterId: "c2", due: "2026-12-10" }, { text: "Leggere", chapterId: null, due: null }]);
    expect(r.questions).toEqual(["Serve un'appendice?"]);
    expect(parseNotes("boh", chapters)).toEqual({ decisions: [], actions: [], questions: [] });
  });
  it("azioni aperte e stato condiviso senza dati privati", () => {
    const m1 = meeting("2026-11-10", { notes: "APPUNTI PRIVATI", decisions: ["D1"], actions: [{ id: "a1", text: "A1", chapterId: null, due: null, done: false, taskId: "t1" }, { id: "a2", text: "A2", chapterId: null, due: null, done: false, taskId: null }] });
    const m2 = meeting("2026-12-05", { topics: ["Argomento"] });
    const done = (id: string) => id === "t1";
    expect(openActions([{ id: "m1", data: m1 }], done).map((a) => a.action.id)).toEqual(["a2"]);
    const s = sharedStatus({ title: "T", student: "S", course: "C", deadline: null, progress: 0.456, totalWords: 100, targetWords: null, chapters: [], meetings: [m1, m2], include: { topics: true, decisions: true, actions: false }, today: "2026-11-27", now: "N", taskDone: done }, 1);
    expect(s.progress).toBe(0.46);
    expect(s.nextMeeting).toEqual({ when: "2026-12-05", title: "Incontro", topics: ["Argomento"] });
    expect(s.decisions).toEqual([{ date: "2026-11-10", text: "D1" }]);
    expect(s.actions).toEqual([]);
    expect(JSON.stringify(s)).not.toContain("APPUNTI");
  });
});
