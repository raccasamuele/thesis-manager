/**
 * Storico delle parole: un valore per giorno (il totale a fine giornata, cioè all'ultima
 * sincronizzazione di quel giorno). Da qui le parole scritte al giorno, senza IA.
 */
import { dayKey, parseDay } from "./format";

export type DayTotals = Record<string, { total: number; byChapter: Record<string, number>; /** Totale all'inizio del giorno (ultima lettura dei giorni prima, o la prima di oggi). */ base?: number }>;

/**
 * Parole nette scritte in ciascuno degli ultimi `n` giorni fino a `today` incluso.
 * Un giorno senza sincronizzazione vale 0; il primo giorno registrato in assoluto non conta come
 * scritto (è la base di partenza). I tagli contano 0 nel grafico, non valori negativi.
 */
export function dailyWritten(days: DayTotals, today: Date, n = 14): number[] {
  const keys = Object.keys(days).sort();
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const k = dayKey(d);
    const cur = days[k];
    if (!cur) { out.push(0); continue; }
    const prevKey = keys.filter((x) => x < k).pop();
    const base = cur.base ?? (prevKey ? days[prevKey].total : cur.total);
    out.push(Math.max(0, cur.total - base));
  }
  return out;
}

/** Unisce i documenti di più anni in un'unica mappa giorno → totali. */
export function mergeYears(years: Array<{ days: DayTotals } | undefined>): DayTotals {
  return Object.assign({}, ...years.filter(Boolean).map((y) => y!.days));
}

/** Aggiunge (o sostituisce) il giorno nel documento dell'anno, restituendo il nuovo contenuto. */
export function withDay(days: DayTotals | undefined, date: Date, value: DayTotals[string], prevTotal?: number | null): DayTotals {
  const k = dayKey(date);
  const cur = days?.[k];
  const base = cur?.base ?? cur?.total ?? prevTotal ?? value.total;
  return { ...(days ?? {}), [k]: { ...value, base } };
}

/** Totale parole a una data (l'ultimo valore registrato fino a quel giorno). */
export function totalAt(days: DayTotals, date: Date): number | null {
  const k = dayKey(date);
  const prev = Object.keys(days).filter((x) => x <= k).sort().pop();
  return prev ? days[prev].total : null;
}

export { parseDay };
