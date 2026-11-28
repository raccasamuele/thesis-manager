/** Formattazione in italiano: numeri, date, durate. Pura, testabile. */
// useGrouping "always": in italiano Intl non separa le migliaia sotto 10.000 (2310 → 2.310).
const nf = new Intl.NumberFormat("it-IT", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions);
export const fmtInt = (n: number): string => nf.format(Math.round(n));

const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const MONTHS_LONG = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const DAYS_LONG = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

/** "YYYY-MM-DD" → Date a mezzanotte locale. */
export function parseDay(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function daysBetween(a: Date, b: Date): number {
  const A = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const B = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((B - A) / 86_400_000);
}
export const fmtDayShort = (d: Date): string => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
export const fmtDayLong = (d: Date): string => `${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
export const fmtWeekday = (d: Date): string => DAYS_LONG[d.getDay()];
export const monthShort = (d: Date): string => MONTHS[d.getMonth()];

/** "oggi", "domani", "tra 3 giorni", "ieri", "2 giorni fa". */
export function relativeDays(n: number): string {
  if (n === 0) return "oggi";
  if (n === 1) return "domani";
  if (n === -1) return "ieri";
  return n > 0 ? `tra ${n} giorni` : `${-n} giorni fa`;
}

/** Tempo trascorso breve: "adesso", "12 min fa", "3 h fa", "ieri", "4 g fa". */
export function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return "adesso";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min fa`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h fa`;
  const d = Math.round(h / 24);
  return d === 1 ? "ieri" : `${d} g fa`;
}

/** 45 → "45 min", 90 → "1 h 30", 120 → "2 h". */
export function fmtMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}
