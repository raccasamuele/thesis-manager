import { describe, it, expect, vi } from "vitest";
import { Store, MemoryDB, memoryStore, storeError, StoreError } from "../src/data/store";
import { paths, safeId } from "../src/data/paths";
import { migrate } from "../src/data/migrations";
import { newProject, SCHEMA_VERSION } from "../src/data/schema";

describe("Store", () => {
  it("una scrittura alla volta per documento", async () => {
    let active = 0;
    let maxActive = 0;
    const order: number[] = [];
    const fake = {
      doc: () => ({
        set: async (d: { n: number }) => { active++; maxActive = Math.max(maxActive, active); await new Promise((r) => setTimeout(r, 5)); order.push(d.n); active--; },
      }),
      collection: () => ({}),
    };
    const s = new Store(fake as never);
    await Promise.all([1, 2, 3].map((n) => s.set("a/b", { n })));
    expect(maxActive).toBe(1);
    expect(order).toEqual([1, 2, 3]);
  });

  it("riprova una volta sugli errori transitori", async () => {
    let calls = 0;
    const fake = { doc: () => ({ set: async () => { calls++; if (calls === 1) throw { code: "unavailable" }; } }), collection: () => ({}) };
    await new Store(fake as never).set("a/b", {});
    expect(calls).toBe(2);
  });

  it("non riprova gli errori definitivi e li traduce", async () => {
    const fake = { doc: () => ({ set: async () => { throw { code: "quota_exceeded", message: "x" }; } }), collection: () => ({}) };
    await expect(new Store(fake as never).set("a/b", {})).rejects.toMatchObject({ code: "quota_exceeded" });
  });

  it("scade dopo 10 secondi sul caricamento", async () => {
    vi.useFakeTimers();
    const fake = { doc: () => ({ get: () => new Promise(() => {}) }), collection: () => ({}) };
    const p = new Store(fake as never).get("a/b");
    vi.advanceTimersByTime(10_001);
    await expect(p).rejects.toMatchObject({ code: "timeout" });
    vi.useRealTimers();
  });

  it("archivio in memoria: set, get, list, delete", async () => {
    const s = memoryStore();
    expect(s.persistent).toBe(false);
    const P = paths("u1");
    await s.set(P.task("t1"), { title: "A" });
    await s.set(P.task("t2"), { title: "B" });
    expect(await s.get(P.task("t1"))).toEqual({ title: "A" });
    expect((await s.list(P.tasks)).map((d) => d.id)).toEqual(["t1", "t2"]);
    await s.delete(P.task("t1"));
    expect(await s.get(P.task("t1"))).toBeUndefined();
  });

  it("MemoryDB rifiuta percorsi con parità sbagliata", () => {
    const db = new MemoryDB();
    expect(() => db.doc("a/b/c")).toThrow(TypeError);
    expect(() => db.collection("a/b")).toThrow(TypeError);
  });

  it("codice sconosciuto = unavailable", () => {
    const e = storeError({ code: "boh" });
    expect(e).toBeInstanceOf(StoreError);
    expect(e.message).toMatch(/non risponde/);
  });
});

describe("percorsi", () => {
  it("tutto sotto data/users/<id> con parità corretta", () => {
    const P = paths("abc");
    for (const p of [P.project, P.settings, P.chapter("x"), P.task("y"), P.snapshot("f"), P.history(2026), P.activity, P.sync, P.suggestion]) {
      expect(p.startsWith("data/users/abc/")).toBe(true);
      expect(p.split("/").length % 2).toBe(0);
    }
    for (const c of [P.chapters, P.tasks]) expect(c.split("/").length % 2).toBe(1);
  });
  it("safeId toglie i caratteri non ammessi", () => {
    expect(safeId("1A/b c?")).toBe("1A_b_c_");
    expect(safeId("..")).toBe("_");
  });
});

describe("migrate", () => {
  it("riempie i campi mancanti e imposta la versione", () => {
    const p = migrate("project", { title: "Tesi" }, newProject());
    expect(p.title).toBe("Tesi");
    expect(p.milestones).toEqual([]);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
  });
  it("documento assente = valori predefiniti", () => {
    expect(migrate("project", undefined, newProject()).setupDone).toBe(false);
  });
});
