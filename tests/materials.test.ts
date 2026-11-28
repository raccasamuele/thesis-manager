import { describe, it, expect } from "vitest";
import { materialState, kindOf, parseCsv, makePreview, staleByChapter } from "../src/core/materials";

describe("materiali", () => {
  it("è da aggiornare solo se il file cambia dopo l'ultima conferma", () => {
    expect(materialState({ modifiedTime: "2026-11-27T10:00:00Z", inThesisAt: "2026-11-27T11:00:00Z", error: null })).toBe("ok");
    expect(materialState({ modifiedTime: "2026-11-27T12:00:00Z", inThesisAt: "2026-11-27T11:00:00Z", error: null })).toBe("stale");
    expect(materialState({ modifiedTime: "2026-11-27T11:00:00.500Z", inThesisAt: "2026-11-27T11:00:00Z", error: null })).toBe("ok");
    expect(materialState({ modifiedTime: null, inThesisAt: null, error: null })).toBe("unknown");
    expect(materialState({ modifiedTime: "x", inThesisAt: null, error: "no" })).toBe("error");
  });
  it("riconosce il tipo di file", () => {
    expect(kindOf("application/vnd.google-apps.spreadsheet", "Risultati")).toBe("sheet");
    expect(kindOf("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "a")).toBe("xlsx");
    expect(kindOf(undefined, "dati.CSV")).toBe("csv");
    expect(kindOf("image/png", "grafico")).toBe("image");
    expect(kindOf(undefined, "nota.txt")).toBe("other");
  });
  it("legge CSV con virgolette e punto e virgola", () => {
    expect(parseCsv('a;b;c\n1;"2;5";"di ""x"""\n')).toEqual([["a", "b", "c"], ["1", "2;5", 'di "x"']]);
    expect(parseCsv("x,y\r\n1,2")).toEqual([["x", "y"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2\n3\t4", 2)).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("anteprima compatta", () => {
    const rows = Array.from({ length: 30 }, (_, i) => Array.from({ length: 12 }, (_, j) => (i === 5 ? "" : `${i}-${j}` + (j === 0 ? "x".repeat(60) : ""))));
    const p = makePreview(rows);
    expect(p.totalRows).toBe(29);
    expect(p.totalCols).toBe(12);
    expect(p.rows.length).toBe(12);
    expect(p.rows[0].length).toBe(8);
    expect(p.rows[0][0].length).toBe(40);
  });
  it("conta i materiali da aggiornare per capitolo", () => {
    const m = staleByChapter([
      { chapterId: "c1", modifiedTime: "2026-11-27T12:00:00Z", inThesisAt: "2026-11-27T11:00:00Z", error: null },
      { chapterId: "c1", modifiedTime: "2026-11-27T10:00:00Z", inThesisAt: "2026-11-27T11:00:00Z", error: null },
      { chapterId: null, modifiedTime: null, inThesisAt: null, error: null },
    ]);
    expect(m.get("c1")).toEqual({ total: 2, stale: 1 });
    expect(m.get(null)).toEqual({ total: 1, stale: 0 });
  });
});
