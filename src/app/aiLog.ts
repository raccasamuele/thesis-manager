/**
 * Registro d'uso dell'IA (PLAN §2.5): ogni volta che Claude produce un testo per l'utente se ne
 * annota il tipo, la data e la quantità. Un documento al mese, al massimo 400 voci.
 */
import { app } from "./state";
import { SCHEMA_VERSION } from "../data/schema";

export type AiKind = "priorita" | "scheda" | "domanda" | "trascrizione" | "avvio" | "revisione" | "assistente" | "scrittura" | "fonti-affermazioni" | "briefing" | "appunti" | "glossario" | "discussione";
export const AI_KIND_LABEL: Record<AiKind, string> = {
  priorita: "Priorità del giorno", scheda: "Scheda di una fonte", domanda: "Domanda alla biblioteca", trascrizione: "Trascrizione di pagine scansionate", avvio: "Proposta di indice per l'avvio", revisione: "Revisione di un capitolo", assistente: "Domanda all'assistente", scrittura: "Scrittura assistita", "fonti-affermazioni": "Mappa affermazioni e fonti", briefing: "Briefing per il relatore", appunti: "Appunti di un incontro", glossario: "Proposta di glossario", discussione: "Preparazione della discussione",
};

export interface AiLogEntry { at: string; kind: AiKind; what: string; tier: string; inChars: number; outChars: number }

let chain: Promise<unknown> = Promise.resolve();

export function logAi(e: Omit<AiLogEntry, "at">): Promise<void> {
  const run = async () => {
    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    const path = app.p.aiLog(month);
    const cur = (await app.store.get(path)) as { entries?: AiLogEntry[] } | undefined;
    const entries = [...(cur?.entries ?? []), { ...e, what: e.what.slice(0, 200), at: now.toISOString() }].slice(-400);
    await app.store.set(path, { schemaVersion: SCHEMA_VERSION, month, entries });
  };
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  return p.catch(() => undefined);
}

export async function readAiLog(months = 3): Promise<AiLogEntry[]> {
  const out: AiLogEntry[] = [];
  const d = new Date();
  for (let i = 0; i < months; i++) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7);
    const doc = (await app.store.get(app.p.aiLog(m)).catch(() => undefined)) as { entries?: AiLogEntry[] } | undefined;
    out.push(...(doc?.entries ?? []));
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
