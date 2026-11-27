import { SCHEMA_VERSION } from "./schema";

type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;
/** Migrazioni per tipo di documento: indice = versione di partenza. Vuote finché lo schema è alla 1. */
const MIGRATIONS: Record<string, Migration[]> = {};

/**
 * Porta un documento letto alla versione corrente dello schema, riempiendo i campi mancanti con i
 * valori predefiniti. Un documento di una versione futura (app più vecchia del dato) resta com'è.
 */
export function migrate<T>(kind: string, raw: Record<string, unknown> | undefined, defaults: T): T {
  if (!raw) return defaults;
  let doc = { ...raw };
  let v = typeof doc.schemaVersion === "number" ? doc.schemaVersion : 0;
  const steps = MIGRATIONS[kind] ?? [];
  while (v < SCHEMA_VERSION) {
    const step = steps[v];
    if (step) doc = step(doc);
    v++;
  }
  return { ...defaults, ...doc, schemaVersion: Math.max(v, Number(doc.schemaVersion) || 0) } as T;
}
