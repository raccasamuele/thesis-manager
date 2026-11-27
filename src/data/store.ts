/**
 * Livello dati sopra la capability `db` (PLAN §5):
 * - una scrittura alla volta per documento (coda per percorso), mai dal rendering;
 * - timer di 10 s su ogni caricamento: oltre, si dice che i dati non sono raggiungibili;
 * - codici d'errore tradotti in messaggi in italiano che dicono cosa fare;
 * - senza `db` (vista senza consenso, anteprima locale) un archivio in memoria per la sessione.
 */
type DB = ClaudeCapabilityMap["db"];

export const LOAD_TIMEOUT_MS = 10_000;

export class StoreError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const MESSAGES: Record<string, string> = {
  invalid_argument: "Il database ha rifiutato i dati: potresti non avere i permessi di scrittura su questa copia dell'app.",
  resource_exhausted: "Troppe operazioni ravvicinate sul database. Riprova tra qualche secondo.",
  quota_exceeded: "Il database dell'app è pieno. Esporta un backup ed elimina dati vecchi (per esempio lo storico).",
  unavailable: "Il database non risponde in questo momento. Riprova tra poco.",
  revoked: "L'accesso al database è stato revocato in questa sessione.",
  not_granted: "Il database non è disponibile in questa vista.",
  capability_disabled: "Il database non è disponibile in questa versione dell'app di Claude.",
  capability_removed: "Il database non è disponibile in questa versione dell'app di Claude.",
  transform_error: "Dati non validi per il database.",
  timeout: "Il database non ha risposto entro 10 secondi. Controlla la connessione: i dati mostrati potrebbero non essere aggiornati.",
};

export function storeError(e: unknown): StoreError {
  if (e instanceof StoreError) return e;
  const code = (e && typeof e === "object" && "code" in e && typeof (e as { code: unknown }).code === "string" ? (e as { code: string }).code : "unavailable") as string;
  return new StoreError(code, MESSAGES[code] ?? MESSAGES.unavailable);
}

function withTimeout<T>(p: Promise<T>, ms = LOAD_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new StoreError("timeout", MESSAGES.timeout)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Copia JSON pura: niente undefined, Date o oggetti congelati dentro le scritture. */
const plain = <T>(v: T): Record<string, unknown> => JSON.parse(JSON.stringify(v));

export interface Doc<T> {
  id: string;
  data: T;
}

export class Store {
  private chains = new Map<string, Promise<unknown>>();
  readonly persistent: boolean;

  constructor(private db: DB) {
    this.persistent = !(db instanceof MemoryDB);
  }

  async get(path: string): Promise<Record<string, unknown> | undefined> {
    try {
      const snap = await withTimeout(this.db.doc(path).get());
      return snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
    } catch (e) {
      throw storeError(e);
    }
  }

  async list(collection: string): Promise<Array<Doc<Record<string, unknown>>>> {
    try {
      const snap = await withTimeout(this.db.collection(collection).get());
      return snap.docs.filter((d) => d.exists).map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
    } catch (e) {
      throw storeError(e);
    }
  }

  /** Scrittura completa; accodata dietro l'eventuale scrittura in corso sullo stesso documento. */
  set(path: string, data: unknown): Promise<void> {
    return this.enqueue(path, () => this.db.doc(path).set(plain(data)));
  }

  /** Unione di campi su un documento esistente. */
  update(path: string, data: Record<string, unknown>): Promise<void> {
    return this.enqueue(path, () => this.db.doc(path).update(plain(data)));
  }

  delete(path: string): Promise<void> {
    return this.enqueue(path, () => this.db.doc(path).delete());
  }

  newId(collection: string): string {
    return this.db.collection(collection).doc().id;
  }

  /** Ascolta una collezione. `onStale` scatta se entro 10 s non arriva un dato confermato. */
  watch(collection: string, next: (docs: Array<Doc<Record<string, unknown>>>, fromCache: boolean) => void, onError: (e: StoreError) => void, onStale?: () => void): () => void {
    let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => { timer = null; onStale?.(); }, LOAD_TIMEOUT_MS);
    const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
    const unsub = this.db.collection(collection).onSnapshot(
      (snap) => {
        if (!snap.metadata.fromCache) clear();
        next(snap.docs.filter((d) => d.exists).map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> })), snap.metadata.fromCache);
      },
      (e) => { clear(); onError(storeError(e)); },
    );
    return () => { clear(); unsub(); };
  }

  watchDoc(path: string, next: (data: Record<string, unknown> | undefined, fromCache: boolean) => void, onError: (e: StoreError) => void, onStale?: () => void): () => void {
    let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => { timer = null; onStale?.(); }, LOAD_TIMEOUT_MS);
    const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
    const unsub = this.db.doc(path).onSnapshot(
      (snap) => {
        if (!snap.metadata.fromCache) clear();
        next(snap.exists ? (snap.data() as Record<string, unknown>) : undefined, snap.metadata.fromCache);
      },
      (e) => { clear(); onError(storeError(e)); },
    );
    return () => { clear(); unsub(); };
  }

  private enqueue(path: string, op: () => Promise<void>): Promise<void> {
    const prev = this.chains.get(path) ?? Promise.resolve();
    const run = async () => {
      try {
        await op();
      } catch (e) {
        const err = storeError(e);
        if (err.code !== "unavailable") throw err;
        await sleep(400 + Math.random() * 800); // una sola nuova prova dopo un ritardo casuale
        try { await op(); } catch (e2) { throw storeError(e2); }
      }
    };
    const next = prev.catch(() => undefined).then(run);
    this.chains.set(path, next);
    next.finally(() => { if (this.chains.get(path) === next) this.chains.delete(path); }).catch(() => undefined);
    return next;
  }
}

/* ---------------- Archivio in memoria (senza db, e per i test) ---------------- */

type Listener = () => void;

/** Implementa il sottoinsieme di `db` usato dall'app. I dati vivono solo fino alla chiusura. */
export class MemoryDB {
  private docs = new Map<string, Record<string, unknown>>();
  private listeners = new Set<Listener>();
  private seq = 0;

  private emit() { queueMicrotask(() => this.listeners.forEach((l) => l())); }
  private snap(path: string) {
    const d = this.docs.get(path);
    const id = path.slice(path.lastIndexOf("/") + 1);
    return { id, exists: !!d, data: () => (d ? structuredClone(d) : undefined), metadata: { fromCache: false, hasPendingWrites: false } };
  }
  private children(col: string) {
    return [...this.docs.keys()].filter((k) => k.startsWith(col + "/") && !k.slice(col.length + 1).includes("/")).sort();
  }

  doc(path: string) {
    if (path.split("/").length % 2) throw new TypeError("Percorso di documento con numero di segmenti dispari: " + path);
    return {
      id: path.slice(path.lastIndexOf("/") + 1),
      path,
      get: async () => this.snap(path),
      set: async (data: Record<string, unknown>) => { this.docs.set(path, structuredClone(data)); this.emit(); },
      update: async (data: Record<string, unknown>) => {
        const cur = this.docs.get(path);
        if (!cur) throw { code: "invalid_argument", message: "missing" };
        this.docs.set(path, { ...cur, ...structuredClone(data) });
        this.emit();
      },
      delete: async () => { this.docs.delete(path); this.emit(); },
      onSnapshot: (next: (s: ReturnType<MemoryDB["snap"]>) => void) => {
        const l = () => next(this.snap(path));
        this.listeners.add(l);
        queueMicrotask(l);
        return () => this.listeners.delete(l);
      },
      collection: (sub: string) => this.collection(`${path}/${sub}`),
      acquire: async () => ({ acquired: true }),
    };
  }

  collection(col: string) {
    if (col.split("/").length % 2 === 0) throw new TypeError("Percorso di collezione con numero di segmenti pari: " + col);
    const query = () => {
      const docs = this.children(col).map((p) => this.snap(p));
      return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } };
    };
    const self = {
      path: col,
      doc: (id?: string) => this.doc(`${col}/${id ?? `m${Date.now().toString(36)}${(this.seq++).toString(36)}`}`),
      add: async (data: Record<string, unknown>) => { const r = self.doc(); await r.set(data); return r; },
      get: async () => query(),
      onSnapshot: (next: (s: ReturnType<typeof query>) => void) => {
        const l = () => next(query());
        this.listeners.add(l);
        queueMicrotask(l);
        return () => this.listeners.delete(l);
      },
      where: () => self,
      orderBy: () => self,
      limit: () => self,
    };
    return self;
  }
}

export function memoryStore(): Store {
  return new Store(new MemoryDB() as unknown as DB);
}
