/**
 * Riepilogo compatto per «Suggerisci le priorità»: solo dati calcolati (capitoli, attività,
 * scadenze), mai il testo della tesi. Funzione pura, così il contenuto inviato è verificabile.
 */
import { daysBetween, parseDay } from "./format";

export interface SummaryInput {
  today: string;
  deadline: string | null;
  milestones: Array<{ label: string; date: string }>;
  chapters: Array<{ n: string; title: string; status: string; words: number; target: number | null; openComments: number; objectivesOpen: number }>;
  tasks: Array<{ title: string; priority: number; estimateMin: number | null; due: string | null; status: string; chapter: string | null }>;
  wordsLast7: number;
}

export function compactSummary(s: SummaryInput): string {
  const t = parseDay(s.today);
  const rel = (d: string) => { const n = daysBetween(t, parseDay(d)); return n === 0 ? "oggi" : n > 0 ? `tra ${n} g` : `${-n} g fa`; };
  const lines: string[] = [];
  lines.push(`Oggi: ${s.today}.` + (s.deadline ? ` Consegna: ${s.deadline} (${rel(s.deadline)}).` : " Consegna non impostata."));
  const ms = s.milestones.filter((m) => daysBetween(t, parseDay(m.date)) >= -7);
  if (ms.length) lines.push("Tappe: " + ms.map((m) => `${m.label} ${m.date} (${rel(m.date)})`).join("; ") + ".");
  lines.push(`Parole scritte negli ultimi 7 giorni: ${s.wordsLast7}.`);
  lines.push("Capitoli (n | titolo | stato | parole/obiettivo | commenti relatore aperti | obiettivi aperti):");
  for (const c of s.chapters) lines.push(`- ${c.n} | ${c.title.slice(0, 80)} | ${c.status} | ${c.words}/${c.target ?? "?"} | ${c.openComments} | ${c.objectivesOpen}`);
  const open = s.tasks.filter((x) => x.status !== "done").slice(0, 40);
  lines.push(`Attività aperte (${open.length}; titolo | priorità 0-3 | stima | scadenza | stato | capitolo):`);
  for (const x of open) lines.push(`- ${x.title.slice(0, 100)} | ${x.priority} | ${x.estimateMin ? x.estimateMin + " min" : "?"} | ${x.due ? `${x.due} (${rel(x.due)})` : "-"} | ${x.status} | ${x.chapter ?? "-"}`);
  return lines.join("\n");
}

export const SUGGEST_INSTRUCTIONS = `Sei l'assistente di uno studente che scrive la tesi. Ricevi un riepilogo calcolato dall'app (non il testo della tesi).
Proponi da 3 a 5 priorità per OGGI, in ordine. Ogni priorità è un'azione concreta e fattibile in giornata, legata a un'attività o a un capitolo del riepilogo.
Per ognuna scrivi il perché in una frase, citando i dati del riepilogo (scadenze, commenti aperti, parole mancanti). Non inventare dati che non ci sono.
Scrivi in italiano, tono sobrio. Rispondi SOLO con JSON: {"items":[{"title":"...","why":"..."}]}`;

export function parseSuggestion(v: unknown): Array<{ title: string; why: string }> {
  const items = (v && typeof v === "object" && Array.isArray((v as { items?: unknown }).items) ? (v as { items: unknown[] }).items : Array.isArray(v) ? v : []) as unknown[];
  return items
    .filter((x): x is { title: unknown; why: unknown } => !!x && typeof x === "object")
    .map((x) => ({ title: String(x.title ?? "").slice(0, 200), why: String(x.why ?? "").slice(0, 400) }))
    .filter((x) => x.title)
    .slice(0, 5);
}

/** Impronta del riepilogo: se non cambia, il suggerimento salvato resta valido. */
export function summaryKey(summary: string): string {
  let h = 5381;
  for (let i = 0; i < summary.length; i++) h = ((h << 5) + h + summary.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
