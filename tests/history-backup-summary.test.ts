import { describe, it, expect } from "vitest";
import { dailyWritten, withDay, totalAt, mergeYears } from "../src/core/history";
import { makeBackup, parseBackup, backupSummary, backupFileName, BackupError } from "../src/core/backup";
import { compactSummary, parseSuggestion, summaryKey } from "../src/core/summary";

describe("storico parole", () => {
  const days = {
    "2026-11-20": { total: 1000, byChapter: {} },
    "2026-11-24": { total: 1300, byChapter: {} },
    "2026-11-25": { total: 1250, byChapter: {} },
    "2026-11-27": { total: 1600, byChapter: {} },
  };
  it("calcola le parole nette scritte al giorno", () => {
    const out = dailyWritten(days, new Date(2026, 10, 27), 4);
    expect(out).toEqual([300, 0, 0, 350]); // un taglio conta 0, non negativo
    expect(dailyWritten(days, new Date(2026, 10, 27), 8)).toEqual([0, 0, 0, 0, 300, 0, 0, 350]);
  });
  it("conta anche le parole scritte nel giorno della prima lettura", () => {
    let d = withDay(undefined, new Date(2026, 10, 27, 9), { total: 1000, byChapter: {} }, null);
    d = withDay(d, new Date(2026, 10, 27, 18), { total: 1240, byChapter: {} }, null);
    expect(dailyWritten(d, new Date(2026, 10, 27), 1)).toEqual([240]);
    const next = withDay(d, new Date(2026, 10, 28), { total: 1300, byChapter: {} }, 1240);
    expect(dailyWritten(next, new Date(2026, 10, 28), 2)).toEqual([240, 60]);
  });
  it("il primo giorno registrato è la base, non conta come scritto", () => {
    expect(dailyWritten({ "2026-11-27": { total: 5000, byChapter: {} } }, new Date(2026, 10, 27), 2)).toEqual([0, 0]);
  });
  it("aggiunge e legge i giorni", () => {
    const d = withDay(undefined, new Date(2026, 0, 2), { total: 10, byChapter: { a: 10 } });
    expect(Object.keys(d)).toEqual(["2026-01-02"]);
    expect(totalAt(days, new Date(2026, 10, 26))).toBe(1250);
    expect(totalAt(days, new Date(2026, 0, 1))).toBeNull();
    expect(Object.keys(mergeYears([{ days: d }, undefined, { days }])).length).toBe(5);
  });
});

describe("backup", () => {
  const b = makeBackup(
    [
      { path: "project", data: { title: "T" } },
      { path: "project/chapters/intro", data: { title: "Intro" } },
      { path: "project/tasks/t1", data: { title: "x" } },
      { path: "project/history/2026", data: { days: {} } },
    ],
    { schemaVersion: 1, appVersion: "0.1.0", now: new Date("2026-11-27T10:00:00Z") },
  );
  it("va e torna", () => {
    const back = parseBackup(JSON.stringify(b), 1);
    expect(backupSummary(back)).toMatchObject({ chapters: 1, tasks: 1, hasProject: true });
  });
  it("rifiuta file estranei, versioni future e percorsi fuori dall'area", () => {
    expect(() => parseBackup("{", 1)).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ a: 1 }), 1)).toThrow(/non è un backup/);
    expect(() => parseBackup(JSON.stringify({ ...b, schemaVersion: 9 }), 1)).toThrow(/più recente/);
    expect(() => parseBackup(JSON.stringify({ ...b, docs: [{ path: "../altro/utente", data: {} }] }), 1)).toThrow(/non riconosciuta/);
    expect(() => parseBackup(JSON.stringify({ ...b, docs: [{ path: "project/tasks/a/b", data: {} }] }), 1)).toThrow(BackupError);
  });
  it("nome del file con data e ora", () => {
    expect(backupFileName(new Date(2026, 10, 27, 9, 5))).toBe("thesis-manager-backup-2026-11-27-0905.json");
  });
});

describe("riepilogo per Claude", () => {
  const s = compactSummary({
    today: "2026-11-27",
    deadline: "2027-02-03",
    milestones: [{ label: "Bozza", date: "2026-12-30" }, { label: "Vecchia", date: "2026-01-01" }],
    chapters: [{ n: "1", title: "Introduzione", status: "writing", words: 1200, target: 2000, openComments: 2, objectivesOpen: 1 }],
    tasks: [
      { title: "Commenti §2.3", priority: 3, estimateMin: 45, due: "2026-11-26", status: "todo", chapter: "2" },
      { title: "Fatta", priority: 1, estimateMin: null, due: null, status: "done", chapter: null },
    ],
    wordsLast7: 800,
  });
  it("contiene i dati calcolati e non le attività chiuse", () => {
    expect(s).toContain("tra 68 g");
    expect(s).toContain("Commenti §2.3 | 3 | 45 min | 2026-11-26 (1 g fa)");
    expect(s).not.toContain("Fatta");
    expect(s).not.toContain("Vecchia");
    expect(s).toContain("1 | Introduzione | writing | 1200/2000 | 2 | 1");
  });
  it("legge solo risposte ben formate", () => {
    expect(parseSuggestion({ items: [{ title: "A", why: "b" }, { title: "" }, 3] })).toEqual([{ title: "A", why: "b" }]);
    expect(parseSuggestion("testo")).toEqual([]);
    expect(summaryKey(s)).toBe(summaryKey(s));
  });
});
