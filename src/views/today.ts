import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { ring, bar, prio, chip, panel, empty, button, skeletonRows, statusTag, dueTag, type PillTone } from "../ui/widgets";
import type { ChapterStatus } from "../core/progress";
export type { ChapterStatus };
import { fmtInt, parseDay, daysBetween, fmtDayShort, fmtDayLong, monthShort, relativeDays, fmtMinutes } from "../core/format";

/** Tutto ciò che la schermata «Oggi» mostra: calcolato da codice, mai da Claude (PLAN §2.6). */
export interface TodayModel {
  today: string; // YYYY-MM-DD
  start: string | null;
  deadline: string | null;
  milestones: Array<{ label: string; date: string }>;
  progress: { value: number; parts: Array<{ label: string; done: number; total: number | null }> };
  tasks: Array<{ id: string; title: string; prio: 0 | 1 | 2 | 3; chapter?: string; estimateMin?: number; due?: string; done: boolean }>;
  chapters: Array<{ id: string; n: string; title: string; status: ChapterStatus; words: number; target: number }>;
  deadlines: Array<{ date: string; label: string; kind: "consegna" | "relatore" | "attività" | "ateneo" }>;
  changes: Array<{ kind: "edit" | "comment" | "sync"; title: string; detail: string; delta?: number; at: number }>;
  words: { days: number[]; total: number };
  suggestion: { items: Array<{ title: string; why: string }>; at: number } | null;
  canSuggest: boolean;
}

export const CHAPTER_STATUS: Record<ChapterStatus, { label: string; tone: PillTone }> = {
  todo: { label: "Da iniziare", tone: "idle" },
  draft: { label: "Scaletta", tone: "draft" },
  writing: { label: "In scrittura", tone: "progress" },
  review: { label: "In revisione", tone: "warn" },
  supervisor: { label: "Dal relatore", tone: "info" },
  done: { label: "Completato", tone: "ok" },
};

export interface TodayHandlers {
  onSuggest: () => Promise<TodayModel["suggestion"]>;
  onToggleTask: (id: string, done: boolean) => void;
  onOpenChapter: (id: string) => void;
  onAddTask: () => void;
}

export function renderToday(root: HTMLElement, m: TodayModel, on: TodayHandlers): void {
  clear(root);
  const today = parseDay(m.today);
  root.append(hero(m, today), h("div", { class: "today-grid" }, h("div", { class: "stack" }, tasksPanel(m, today, on), chaptersPanel(m, on)), h("div", { class: "stack" }, suggestPanel(m, on), deadlinesPanel(m, today), changesPanel(m), wordsPanel(m))));
}

function hero(m: TodayModel, today: Date): HTMLElement {
  const left = m.deadline ? daysBetween(today, parseDay(m.deadline)) : null;
  const countdown = h(
    "div",
    { class: "countdown" },
    h("span", { class: "eyebrow", text: "Consegna" }),
    left == null
      ? h("div", { class: "countdown-num" }, h("span", { text: "Data di consegna non impostata" }))
      : h("div", { class: "countdown-num" }, h("strong", { text: fmtInt(Math.abs(left)) }), h("span", { text: left >= 0 ? (left === 1 ? "giorno" : "giorni") : "giorni di ritardo" })),
    m.deadline ? h("span", { class: "countdown-date", text: fmtDayLong(parseDay(m.deadline)) }) : null,
  );

  let timeline: HTMLElement = h("div");
  if (m.start && m.deadline) {
    const s = parseDay(m.start);
    const e = parseDay(m.deadline);
    const span = Math.max(1, daysBetween(s, e));
    const pos = (d: Date) => Math.max(0, Math.min(100, (daysBetween(s, d) / span) * 100));
    const nowPct = pos(today);
    timeline = h(
      "div",
      { class: "timeline", role: "img", "aria-label": `Linea del tempo: trascorso il ${Math.round(nowPct)}% del periodo tra inizio e consegna` },
      h(
        "div",
        { class: "timeline-track" },
        h("div", { class: "timeline-fill", style: `width:${nowPct}%` }),
        h("span", { class: "milestone start done", style: "left:0%" }, h("span", { class: "milestone-label", text: fmtDayShort(s) })),
        m.milestones.map((ms) => {
          const d = parseDay(ms.date);
          return h("span", { class: "milestone mid" + (d <= today ? " done" : ""), style: `left:${pos(d)}%`, title: `${ms.label} · ${fmtDayShort(d)}` }, h("span", { class: "milestone-label", text: ms.label }));
        }),
        h("span", { class: "milestone end", style: "left:100%" }, h("span", { class: "milestone-label", text: fmtDayShort(e) })),
        h("span", { class: "timeline-now", style: `left:${nowPct}%` }),
      ),
    );
  }

  const progress = h(
    "div",
    { class: "hero-progress" },
    ring(m.progress.value, "Avanzamento della tesi", 72, 7),
    h(
      "div",
      null,
      h("span", { class: "eyebrow", text: "Avanzamento" }),
      h("dl", null, m.progress.parts.flatMap((p) => [h("dt", { text: p.label }), h("dd", { text: p.total == null ? fmtInt(p.done) : `${fmtInt(p.done)}/${fmtInt(p.total)}` })])),
    ),
  );
  return h("section", { class: "today-hero", "aria-label": "Consegna e avanzamento" }, countdown, timeline, progress);
}

function dueInfo(due: string | undefined, today: Date): { text: string; tone: "crit" | "warn" | "soon" | "idle" } | null {
  if (!due) return null;
  const n = daysBetween(today, parseDay(due));
  if (n < 0) return { text: n === -1 ? "Ieri" : `${-n} giorni fa`, tone: "crit" };
  if (n === 0) return { text: "Oggi", tone: "warn" };
  if (n === 1) return { text: "Domani", tone: "soon" };
  return { text: fmtDayShort(parseDay(due)), tone: "idle" };
}

function tasksPanel(m: TodayModel, today: Date, on: TodayHandlers): HTMLElement {
  const open = m.tasks.filter((t) => !t.done);
  const totalMin = open.reduce((a, t) => a + (t.estimateMin ?? 0), 0);
  const body = m.tasks.length
    ? h(
        "ul",
        { class: "rows" },
        m.tasks.map((t) => {
          const due = dueInfo(t.due, today);
          const cb = h("input", { type: "checkbox", class: "check", id: `task-${t.id}`, checked: t.done, "aria-label": `Completa: ${t.title}` });
          cb.addEventListener("change", () => on.onToggleTask(t.id, cb.checked));
          return h(
            "li",
            { class: "row" },
            cb,
            h(
              "label",
              { class: "row-main", for: `task-${t.id}`, style: t.done ? "opacity:.55;text-decoration:line-through" : undefined },
              h("span", { class: "row-title", text: t.title }),
              h("span", { class: "row-sub" }, t.chapter ? chip(t.chapter, "thesis") : null, t.estimateMin ? h("span", { class: "num", text: fmtMinutes(t.estimateMin) }) : null),
            ),
            h("span", { class: "row-meta" }, due ? dueTag(due.text, due.tone) : null, prio(t.prio)),
          );
        }),
      )
    : empty({ icon: "plan", title: "Niente in programma per oggi", text: "Le attività con scadenza oggi, in ritardo o ad alta priorità compaiono qui. Aggiungine una dal Piano o con il tasto N.", action: button({ label: "Nuova attività", icon: "plus", size: "sm", onClick: on.onAddTask }) });
  return panel({
    title: "Da fare oggi",
    icon: "today",
    count: open.length || undefined,
    actions: [totalMin ? h("span", { class: "hint num", text: `≈ ${fmtMinutes(totalMin)}` }) : null, button({ label: "Nuova attività", icon: "plus", size: "sm", kind: "ghost", iconOnly: true, onClick: on.onAddTask })].filter(Boolean) as Node[],
    body,
    flush: true,
  });
}

function chaptersPanel(m: TodayModel, on: TodayHandlers): HTMLElement {
  const total = m.chapters.reduce((a, c) => a + c.words, 0);
  const target = m.chapters.reduce((a, c) => a + c.target, 0);
  const body = m.chapters.length
    ? h(
        "div",
        { class: "table-scroll" },
        h(
          "table",
          { class: "chapters" },
          h("thead", null, h("tr", null, h("th", { colspan: "2", text: "Capitolo" }), h("th", { class: "hide-sm", text: "Stato" }), h("th", { text: "Parole" }))),
          h(
            "tbody",
            null,
            m.chapters.map((c) => {
              const st = CHAPTER_STATUS[c.status];
              const tr = h(
                "tr",
                { tabindex: "0", onclick: () => on.onOpenChapter(c.id), onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") on.onOpenChapter(c.id); } },
                h("td", { class: "n", text: c.n }),
                h("td", { class: "title", text: c.title }),
                h("td", { class: "hide-sm" }, statusTag(c.status, st.label)),
                h("td", null, h("div", { class: "words-cell" }, bar(c.target ? c.words / c.target : 0, c.status === "done"), h("span", { text: c.target ? `${fmtInt(c.words)} / ${fmtInt(c.target)}` : fmtInt(c.words) }))),
              );
              return tr;
            }),
          ),
        ),
      )
    : empty({ icon: "thesis", title: "Ancora nessun capitolo", text: "I capitoli si ricavano dalle intestazioni del documento della tesi alla prima sincronizzazione." });
  return panel({ title: "Capitoli", icon: "thesis", count: target ? `${fmtInt(total)} / ${fmtInt(target)} parole` : undefined, body, flush: true });
}

function suggestPanel(m: TodayModel, on: TodayHandlers): HTMLElement {
  const host = h("div");
  const render = (s: TodayModel["suggestion"], loading = false) => {
    clear(host);
    if (loading) {
      host.append(h("div", { class: "suggest-body" }, h("span", { class: "origin origin-suggestion" }, icon("compass"), "Claude sta leggendo il riepilogo…"), skeletonRows(3)));
      return;
    }
    if (!s) {
      host.append(
        h(
          "div",
          { class: "suggest-body" },
          h("p", { class: "empty-text", text: "Claude legge un riepilogo compatto di capitoli, attività e scadenze (non il testo della tesi) e propone da cosa partire oggi, con il perché." }),
          m.canSuggest
            ? h("div", null, button({ label: "Suggerisci le priorità", icon: "compass", kind: "primary", size: "sm", onClick: run }))
            : h("div", { class: "notice", dataset: { kind: "info" } }, icon("plug-off"), h("span", { text: "Claude non è disponibile in questa vista. Le priorità calcolate restano in «Da fare oggi»." })),
        ),
      );
      return;
    }
    host.append(
      h(
        "div",
        { class: "suggest-body" },
        h("span", { class: "origin origin-suggestion" }, icon("compass"), "Suggerimento di Claude"),
        h("ol", { class: "suggest-list" }, s.items.map((it) => h("li", null, h("div", null, h("div", { text: it.title }), h("p", { class: "why", text: it.why }))))),
        h("div", { style: "display:flex;align-items:center;gap:8px" }, button({ label: "Rigenera", icon: "sync", size: "sm", kind: "ghost", onClick: run }), h("span", { class: "hint", text: "Da valutare: non modifica il piano." })),
      ),
    );
  };
  const run = async () => {
    render(null, true);
    try {
      render(await on.onSuggest());
    } catch {
      render(m.suggestion);
    }
  };
  render(m.suggestion);
  const p = panel({ title: "Priorità di oggi", icon: "compass", body: host, flush: true, cls: "suggestion" });
  return p;
}

function deadlinesPanel(m: TodayModel, today: Date): HTMLElement {
  const upcoming = m.deadlines.filter((d) => daysBetween(today, parseDay(d.date)) >= 0).slice(0, 5);
  const body = upcoming.length
    ? h(
        "ul",
        { class: "rows" },
        upcoming.map((d) => {
          const date = parseDay(d.date);
          const n = daysBetween(today, date);
          return h(
            "li",
            { class: "row" },
            h("div", { class: "date-tile" + (n <= 7 ? " soon" : "") }, h("b", { text: String(date.getDate()) }), h("small", { text: monthShort(date) })),
            h("div", { class: "row-main" }, h("span", { class: "row-title", text: d.label }), h("span", { class: "row-sub", text: `${d.kind[0].toUpperCase()}${d.kind.slice(1)} · ${relativeDays(n)}` })),
          );
        }),
      )
    : empty({ icon: "calendar", title: "Nessuna scadenza in vista", text: "Scadenze della tesi, incontri e attività con data compaiono qui in ordine." });
  return panel({ title: "Scadenze", icon: "calendar", body, flush: true });
}

function changesPanel(m: TodayModel): HTMLElement {
  const now = Date.now();
  const body = m.changes.length
    ? h(
        "ul",
        { class: "rows" },
        m.changes.map((c) =>
          h(
            "li",
            { class: "row" },
            h("span", { class: "feed-icon" + (c.kind === "comment" ? " comment" : "") }, icon(c.kind === "comment" ? "comment" : c.kind === "sync" ? "sync" : "pulse")),
            h("div", { class: "row-main" }, h("span", { class: "row-title", text: c.title }), h("span", { class: "row-sub" }, h("span", { text: c.detail }), c.delta ? h("span", { class: "delta-plus", text: `${c.delta > 0 ? "+" : "−"}${fmtInt(Math.abs(c.delta))} parole` }) : null)),
            h("span", { class: "row-meta num", text: agoShort(now - c.at) }),
          ),
        ),
      )
    : empty({ icon: "pulse", title: "Nessuna modifica rilevata", text: "Dopo ogni sincronizzazione qui trovi i paragrafi cambiati e i nuovi commenti del relatore." });
  return panel({ title: "Ultime modifiche", icon: "pulse", body, flush: true });
}

function agoShort(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${Math.max(1, min)} min`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `${hrs} h`;
  return `${Math.round(hrs / 24)} g`;
}

function wordsPanel(m: TodayModel): HTMLElement {
  const max = Math.max(1, ...m.words.days);
  const week = m.words.days.slice(-7).reduce((a, b) => a + b, 0);
  const body = h(
    "div",
    null,
    h("div", { class: "stat-line" }, h("strong", { text: `+${fmtInt(week)}` }), h("span", { text: "parole negli ultimi 7 giorni" })),
    h(
      "div",
      { class: "spark", role: "img", "aria-label": `Parole scritte al giorno negli ultimi ${m.words.days.length} giorni; massimo ${fmtInt(max)}` },
      m.words.days.map((v, i) => h("span", { class: i === m.words.days.length - 1 ? "today" : undefined, style: `height:${(v / max) * 100}%`, title: `${fmtInt(v)} parole` })),
    ),
    h("div", { class: "spark-axis" }, h("span", { text: `${m.words.days.length} giorni fa` }), h("span", { text: "oggi" })),
  );
  return panel({ title: "Parole scritte", icon: "trend-up", count: `${fmtInt(m.words.total)} in totale`, body });
}
