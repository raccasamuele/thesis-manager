/**
 * «Sto iniziando la tesi»: indice proposto da Claude (da validare) e piano a ritroso dalla consegna,
 * calcolato dal codice (PLAN §2.6: le date sono deterministiche).
 */

export interface OutlineChapter {
  title: string;
  objectives: string[];
  sections: string[];
  /** Peso relativo del capitolo, da 1 a 5. */
  weight: number;
}

export interface StartProposal {
  chapters: OutlineChapter[];
  questions: string[];
  queries: string[];
  assumptions: string[];
}

export const START_INSTRUCTIONS = `Aiuti uno studente che sta iniziando la tesi di laurea. Ricevi l'argomento, l'obiettivo, i vincoli e la documentazione disponibile.
Proponi, in italiano:
- "chapters": un indice di 4-8 capitoli, ciascuno con "title", 2-4 "objectives" (cosa deve ottenere il capitolo), 2-5 "sections" (titoli dei paragrafi) e "weight" da 1 a 5 (impegno relativo).
- "questions": 2-4 domande di ricerca precise.
- "queries": 4-6 stringhe di ricerca bibliografica brevi, in inglese, adatte a un motore come OpenAlex (parole chiave, niente operatori).
- "assumptions": le ipotesi che hai fatto per mancanza di informazioni.
Non citare articoli, autori, norme o dati specifici: le fonti si cercano dopo nei registri. Rispondi solo con JSON:
{"chapters":[{"title":string,"objectives":string[],"sections":string[],"weight":number}],"questions":string[],"queries":string[],"assumptions":string[]}`;

const strs = (v: unknown, max: number, len = 300): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, len)).slice(0, max) : [];

export function parseProposal(json: unknown): StartProposal {
  const j = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const chapters = (Array.isArray(j.chapters) ? j.chapters : []).flatMap((c) => {
    const o = c as Record<string, unknown>;
    const title = typeof o?.title === "string" ? o.title.trim().slice(0, 160) : "";
    if (!title) return [];
    const w = Number(o.weight);
    return [{ title, objectives: strs(o.objectives, 6), sections: strs(o.sections, 8, 160), weight: Number.isFinite(w) ? Math.min(5, Math.max(1, Math.round(w))) : 3 }];
  }).slice(0, 12);
  return { chapters, questions: strs(j.questions, 6), queries: strs(j.queries, 8, 120), assumptions: strs(j.assumptions, 8) };
}

/** Indice in Markdown, per creare il documento della tesi o copiarlo. */
export function outlineMarkdown(title: string, chapters: OutlineChapter[]): string {
  const out = [`# ${title || "Tesi"}`, ""];
  chapters.forEach((c, i) => {
    out.push(`## ${i + 1}. ${c.title}`, "");
    if (c.objectives.length) out.push(...c.objectives.map((o) => `- Obiettivo: ${o}`), "");
    c.sections.forEach((s, k) => out.push(`### ${i + 1}.${k + 1} ${s}`, ""));
  });
  return out.join("\n");
}

export interface PlannedTask {
  title: string;
  due: string;
  estimateMin: number;
  /** Indice del capitolo nell'indice proposto, se l'attività è legata a un capitolo. */
  chapter: number | null;
  phase: "fonti" | "stesura" | "revisione" | "chiusura";
}

const DAY = 86_400_000;
const parse = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fmt = (t: number) => new Date(t).toISOString().slice(0, 10);

const isIntro = (t: string) => /introdu|premessa|introduction/i.test(t);
const isEnd = (t: string) => /conclusion|considerazioni finali|sviluppi futuri/i.test(t);

/**
 * Piano a ritroso: fonti nel primo 20% del tempo, stesura dei capitoli fino al 75% (in proporzione
 * al peso; introduzione e conclusioni per ultime), revisione fino al 90%, poi chiusura e margine.
 */
export function backwardPlan(chapters: OutlineChapter[], today: string, deadline: string): { tasks: PlannedTask[]; days: number; warning: string | null } {
  const start = parse(today);
  const end = parse(deadline);
  const days = Math.round((end - start) / DAY);
  if (!(days > 0)) return { tasks: [], days, warning: "La data di consegna è già passata o è oggi: impostane una futura." };
  const at = (f: number) => fmt(start + Math.max(1, Math.round(days * f)) * DAY);
  const tasks: PlannedTask[] = [];
  tasks.push({ title: "Cercare e selezionare le fonti principali", due: at(0.1), estimateMin: 240, chapter: null, phase: "fonti" });
  tasks.push({ title: "Leggere le fonti e compilarne le schede", due: at(0.2), estimateMin: 480, chapter: null, phase: "fonti" });

  const order = chapters.map((c, i) => ({ c, i }));
  const mid = order.filter((x) => !isIntro(x.c.title) && !isEnd(x.c.title));
  const ends = order.filter((x) => isEnd(x.c.title));
  const intros = order.filter((x) => isIntro(x.c.title));
  const seq = [...mid, ...ends, ...intros];
  const total = seq.reduce((s, x) => s + x.c.weight, 0) || 1;
  let cursor = 0.2;
  for (const x of seq) {
    cursor += (0.55 * x.c.weight) / total;
    tasks.push({ title: `Prima stesura: ${x.c.title}`, due: at(cursor), estimateMin: 180 * x.c.weight, chapter: x.i, phase: "stesura" });
  }
  tasks.push({ title: "Mandare la bozza completa al relatore", due: at(0.77), estimateMin: 30, chapter: null, phase: "revisione" });
  tasks.push({ title: "Rivedere la tesi con le correzioni del relatore", due: at(0.9), estimateMin: 600, chapter: null, phase: "revisione" });
  tasks.push({ title: "Bibliografia, figure, impaginazione e controllo finale", due: fmt(end - Math.min(3, Math.max(1, Math.round(days * 0.05))) * DAY), estimateMin: 300, chapter: null, phase: "chiusura" });
  const warning = days < 30 ? `Mancano solo ${days} giorni: il piano è molto compresso, valuta con il relatore cosa ridurre.` : null;
  return { tasks, days, warning };
}
