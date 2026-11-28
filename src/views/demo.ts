import type { TodayModel } from "./today";
import { dayKey } from "../core/format";

/** Dati di ESEMPIO per l'anteprima dell'interfaccia: mai salvati, mai mostrati come dati dell'utente. */
export function demoToday(now = new Date()): TodayModel {
  const d = (offset: number) => { const x = new Date(now); x.setDate(x.getDate() + offset); return dayKey(x); };
  const H = 3_600_000;
  return {
    today: dayKey(now),
    start: d(-96),
    deadline: d(68),
    milestones: [
      { label: "Indice approvato", date: d(-61) },
      { label: "Bozza completa", date: d(33) },
    ],
    progress: {
      value: 0.46,
      parts: [
        { label: "Obiettivi coperti", done: 11, total: 22 },
        { label: "Parole", done: 13_480, total: 26_000 },
        { label: "Rivisti dal relatore", done: 1, total: 6 },
        { label: "Commenti del relatore aperti", done: 2, total: null },
      ],
    },
    tasks: [
      { id: "t1", title: "Rispondere ai commenti del relatore sul §2.3", prio: 3, chapter: "2 · Quadro normativo", estimateMin: 45, due: d(-1), done: false },
      { id: "t2", title: "Tabella dei profili di carico orari", prio: 2, chapter: "4 · Caso studio", estimateMin: 90, due: d(0), done: false },
      { id: "t3", title: "Rileggere l'introduzione e tagliare a 2.000 parole", prio: 1, chapter: "1 · Introduzione", estimateMin: 30, due: d(3), done: false },
      { id: "t4", title: "Esportare i grafici della simulazione in vettoriale", prio: 2, chapter: "5 · Risultati", estimateMin: 40, done: true },
    ],
    chapters: [
      { id: "c1", n: "1", title: "Introduzione", status: "supervisor", words: 2_310, target: 2_000 },
      { id: "c2", n: "2", title: "Quadro normativo delle CER", status: "review", words: 4_120, target: 4_500 },
      { id: "c3", n: "3", title: "Modello di simulazione", status: "writing", words: 3_640, target: 6_000 },
      { id: "c4", n: "4", title: "Caso studio: condominio di Torino", status: "writing", words: 2_870, target: 6_000 },
      { id: "c5", n: "5", title: "Risultati e analisi economica", status: "draft", words: 540, target: 5_500 },
      { id: "c6", n: "6", title: "Conclusioni", status: "todo", words: 0, target: 2_000 },
    ],
    deadlines: [
      { date: d(0), label: "Tabella dei profili di carico", kind: "attività" },
      { date: d(6), label: "Incontro con il relatore", kind: "relatore" },
      { date: d(19), label: "Domanda di laurea", kind: "ateneo" },
      { date: d(33), label: "Bozza completa al relatore", kind: "consegna" },
      { date: d(68), label: "Consegna definitiva", kind: "consegna" },
    ],
    changes: [
      { kind: "edit", title: "3 · Modello di simulazione", detail: "4 paragrafi modificati", delta: 312, at: now.getTime() - 2 * H },
      { kind: "comment", title: "Nuovo commento del relatore", detail: "§2.3 Incentivi e tariffa premio", at: now.getTime() - 5 * H },
      { kind: "edit", title: "4 · Caso studio", detail: "1 paragrafo nuovo", delta: 188, at: now.getTime() - 26 * H },
      { kind: "sync", title: "Sincronizzazione con Google Drive", detail: "Backup salvato nella cartella del progetto", at: now.getTime() - 27 * H },
    ],
    words: { days: [220, 0, 410, 380, 120, 0, 0, 640, 510, 290, 0, 720, 460, 312], total: 13_480 },
    suggestion: null,
    canSuggest: true,
  };
}

export function demoSuggestion(): NonNullable<TodayModel["suggestion"]> {
  return {
    at: Date.now(),
    items: [
      { title: "Chiudi i commenti del relatore sul §2.3", why: "È l'unica attività in ritardo e il capitolo 2 è fermo in revisione: sbloccarlo libera la consegna della bozza." },
      { title: "Tabella dei profili di carico", why: "Scade oggi ed è la base dei capitoli 4 e 5, i più indietro rispetto all'obiettivo di parole." },
      { title: "Prepara due domande per l'incontro di giovedì", why: "Mancano 6 giorni: conviene arrivarci con il modello di simulazione già discusso." },
    ],
  };
}
