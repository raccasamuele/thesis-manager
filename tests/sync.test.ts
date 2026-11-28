import { describe, it, expect } from "vitest";
import { applyRead, type PrevChapter } from "../src/core/sync";
import { markdownToBlocks } from "../src/core/markdown";
import { parseGdocComments } from "../src/core/gdocComments";
import type { SourceDoc } from "../src/core/doc";

const doc = (md: string, comments: SourceDoc["comments"] = []): SourceDoc => ({ blocks: markdownToBlocks(md), comments });
const MD1 = "# Introduzione\n\nUno due tre.\n\n## Obiettivi\n\nQuattro cinque.\n\n# Metodo\n\nSei sette otto nove.";
const now = new Date("2026-11-27T10:00:00Z");

describe("applyRead", () => {
  it("prima lettura: crea i capitoli senza attività", () => {
    const r = applyRead({ doc: doc(MD1), prevChapters: [], prevSnapshot: null, modifiedTime: "m1", now });
    expect(r.chapters.map((c) => [c.id, c.data.title, c.data.words, c.isNew])).toEqual([["introduzione", "Introduzione", 5, true], ["metodo", "Metodo", 4, true]]);
    expect(r.chapters[0].data.sections).toEqual([{ key: "obiettivi", title: "Obiettivi", level: 2, words: 2 }]);
    expect(r.activity).toEqual([]);
    expect(r.stats.first).toBe(true);
    expect(r.historyDay).toEqual({ total: 9, byChapter: { introduzione: 5, metodo: 4 } });
  });

  it("seconda lettura: conserva stato e note, segnala le modifiche per capitolo", () => {
    const a = applyRead({ doc: doc(MD1), prevChapters: [], prevSnapshot: null, modifiedTime: "m1", now });
    const prev: PrevChapter[] = a.chapters.map((c) => ({ id: c.id, data: { ...c.data, status: "review", notes: "nota" } }));
    const MD2 = MD1.replace("Sei sette otto nove.", "Sei sette otto nove dieci.");
    const b = applyRead({ doc: doc(MD2), prevChapters: prev, prevSnapshot: a.snapshot, modifiedTime: "m2", now });
    expect(b.chapters.find((c) => c.id === "metodo")!.data).toMatchObject({ status: "review", notes: "nota", words: 5 });
    expect(b.activity).toEqual([{ kind: "edit", title: "Metodo", detail: "1 paragrafo modificato", delta: 1, at: now.getTime() }]);
  });

  it("titolo rinominato nella stessa posizione: stesso capitolo", () => {
    const a = applyRead({ doc: doc(MD1), prevChapters: [], prevSnapshot: null, modifiedTime: null, now });
    const prev = a.chapters.map((c) => ({ id: c.id, data: { ...c.data, notes: c.id } }));
    const b = applyRead({ doc: doc(MD1.replace("# Metodo", "# Metodologia")), prevChapters: prev, prevSnapshot: a.snapshot, modifiedTime: null, now });
    const m = b.chapters.find((c) => c.data.title === "Metodologia")!;
    expect(m.id).toBe("metodo");
    expect(m.data.notes).toBe("metodo");
    expect(b.chapters.some((c) => c.data.missing)).toBe(false);
  });

  it("capitolo eliminato: resta segnato come mancante", () => {
    const a = applyRead({ doc: doc(MD1 + "\n\n# Conclusioni\n\nFine."), prevChapters: [], prevSnapshot: null, modifiedTime: null, now });
    const prev = a.chapters.map((c) => ({ id: c.id, data: c.data }));
    const b = applyRead({ doc: doc(MD1), prevChapters: prev, prevSnapshot: a.snapshot, modifiedTime: null, now });
    expect(b.chapters.find((c) => c.id === "conclusioni")!.data.missing).toBe(true);
  });

  it("associa i commenti al capitolo e segnala solo quelli nuovi", () => {
    const cm = [{ id: "c1", author: "Relatore", text: "Fonte?", quote: "Quattro cinque" }];
    const a = applyRead({ doc: doc(MD1, cm), prevChapters: [], prevSnapshot: null, modifiedTime: null, now });
    expect(a.chapters[0].data.comments[0]).toMatchObject({ id: "c1", sectionKey: "obiettivi", sectionTitle: "Obiettivi" });
    const prev = a.chapters.map((c) => ({ id: c.id, data: c.data }));
    const cm2 = [...cm, { id: "c2", author: "Relatore", text: "Bene", quote: "Sei sette" }];
    const b = applyRead({ doc: doc(MD1, cm2), prevChapters: prev, prevSnapshot: a.snapshot, modifiedTime: null, now });
    expect(b.activity).toEqual([{ kind: "comment", title: "Nuovo commento di Relatore", detail: "Metodo", at: now.getTime() }]);
  });
});

describe("parseGdocComments", () => {
  it("JSON in coda", () => {
    const t = 'Testo\n{"comments":[{"id":"AAA","author":{"displayName":"Prof"},"content":"Da rivedere","quotedFileContent":{"value":"Uno due"},"resolved":false}]}';
    expect(parseGdocComments(t)).toEqual([{ id: "AAA", author: "Prof", text: "Da rivedere", quote: "Uno due", date: undefined, resolved: false, replies: undefined }]);
  });
  it("righe «Comment by»", () => {
    expect(parseGdocComments("x\n[Comment 2 by Mario Rossi]: Manca la fonte")).toEqual([{ id: "gc-2", author: "Mario Rossi", text: "Manca la fonte" }]);
  });
  it("marcatori con legenda", () => {
    const r = parseGdocComments("Il valore è 0,18[a] secondo la stima.\n\n[a] Prof. Bianchi: da dove viene?");
    expect(r[0]).toMatchObject({ id: "gc-a", author: "Prof. Bianchi", text: "da dove viene?", quote: "Il valore è 0,18" });
  });
  it("nessun commento", () => {
    expect(parseGdocComments("Solo testo")).toEqual([]);
  });
});
