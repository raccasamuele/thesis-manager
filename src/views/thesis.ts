/**
 * Tesi: capitoli ricavati dalle intestazioni, parole per capitolo, commenti del relatore per
 * sezione, storico, stato modificabile, obiettivi e note. Tutto calcolato da codice.
 */
import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { panel, empty, button, bar, ring, statusTag } from "../ui/widgets";
import { input, select, textarea, numOrNull } from "../ui/form";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import { chapterChecklist, chapterProgress, STATUS_ORDER, type ChapterStatus } from "../core/progress";
import { CHAPTER_STATUS } from "./today";
import { fmtInt, dayKey, fmtDayShort } from "../core/format";
import { mergeYears } from "../core/history";
import type { Chapter } from "../data/schema";
import type { ChapterText } from "../core/chapterText";
import { cap } from "../runtime/caps";
import { joinPath } from "../sources/adapters";
import type { Doc } from "../data/store";
import { materialsPanel } from "./materials";
import { chapterReviewPanel, filterChapter, markPassages } from "./review";
import { chapterTechPanel } from "./glossary";
import { claimsPanel } from "./assistant";
import { chapterSourcesPanel } from "./sources";
import { staleByChapter } from "../core/materials";

let selected: string | null = null;
export const selectChapter = (id: string | null) => { selected = id; };
export const selectedChapter = () => selected ?? app.data.chapters.find((c) => !c.data.missing)?.id ?? null;

export function inputOf(c: Chapter) {
  return { status: c.status, words: c.words, targetWords: c.targetWords, objectives: c.objectives, supervisorReviewed: c.supervisorReviewed || c.status === "done", openComments: c.comments.filter((x) => !x.resolved).length };
}

export function renderThesis(root: HTMLElement, on: { onSync: () => void; onSetup: () => void }): void {
  clear(root);
  const all = app.data.chapters;
  const live = all.filter((c) => !c.data.missing);
  const gone = all.filter((c) => c.data.missing);
  if (!all.length) {
    const hasSource = !!app.data.project?.source;
    root.append(h("section", { class: "panel" }, empty({
      icon: "thesis",
      title: hasSource ? "Ancora nessun capitolo" : "Scegli dove sta la tesi",
      text: hasSource ? "I capitoli si ricavano dalle intestazioni del documento («Titolo 1», «Titolo 2»…). Sincronizza per leggerlo." : "Indica il documento della tesi: ne ricavo capitoli, parole e commenti, senza mai modificarlo.",
      action: hasSource ? button({ label: "Sincronizza ora", icon: "sync", kind: "primary", onClick: on.onSync }) : button({ label: "Scegli la sorgente", icon: "sources", kind: "primary", onClick: on.onSetup }),
    })));
    return;
  }
  if (!selected || !all.some((c) => c.id === selected)) selected = live[0]?.id ?? all[0].id;

  const listEl = h("nav", { class: "ch-list", "aria-label": "Capitoli" });
  const detail = h("div", { class: "ch-detail" });
  const paintList = () => {
    clear(listEl);
    const stale = staleByChapter(app.data.materials.map((m) => m.data));
    const row = (c: Doc<Chapter>, n: string) => h("button", {
      type: "button", class: "ch-item", "aria-current": c.id === selected ? "true" : undefined,
      onclick: () => { selected = c.id; paintList(); paintDetail(); if (matchMedia("(max-width: 920px)").matches) detail.scrollIntoView({ behavior: "smooth", block: "start" }); },
    },
      h("span", { class: "n num", text: n }),
      h("span", { class: "ch-item-main" }, h("span", { class: "ch-item-title", text: c.data.title }), h("span", { class: "ch-item-sub" }, statusTag(c.data.status, CHAPTER_STATUS[c.data.status].label), h("span", { class: "num", text: `${fmtInt(c.data.words)} parole` }), stale.get(c.id)?.stale ? h("span", { class: "mat-state mat-stale" }, h("i", { "aria-hidden": "true" }), `${stale.get(c.id)!.stale} da aggiornare`) : null)),
      h("span", { class: "ch-item-pct num", text: `${Math.round(chapterProgress(inputOf(c.data)) * 100)}%` }),
    );
    live.forEach((c, i) => listEl.append(row(c, String(i + 1))));
    if (gone.length) {
      listEl.append(h("p", { class: "eyebrow ch-gone-label", text: "Non più nel documento" }));
      gone.forEach((c) => listEl.append(row(c, "–")));
    }
  };
  const paintDetail = () => {
    clear(detail);
    const c = all.find((x) => x.id === selected);
    if (c) detail.append(chapterDetail(c, live.indexOf(c) + 1, () => { paintList(); paintDetail(); }));
  };
  paintList();
  paintDetail();

  const totals = live.reduce((a, c) => ({ w: a.w + c.data.words, t: a.t + (c.data.targetWords ?? 0), cm: a.cm + c.data.comments.filter((x) => !x.resolved).length }), { w: 0, t: 0, cm: 0 });
  const proj = app.data.project;
  root.append(
    h("div", { class: "thesis-stats" },
      stat("Parole", fmtInt(totals.w), totals.t ? `su ${fmtInt(totals.t)} previste` : proj?.targetWords ? `su ${fmtInt(proj.targetWords)} previste` : "obiettivo non impostato"),
      stat("Capitoli", String(live.length), gone.length ? `${gone.length} non più nel documento` : "dalle intestazioni"),
      stat("Commenti aperti", String(totals.cm), "del relatore, nel documento"),
      historyStat(),
    ),
    h("div", { class: "thesis-grid" }, h("section", { class: "panel" }, h("header", { class: "panel-head" }, h("h2", { class: "panel-title" }, icon("thesis"), "Capitoli")), listEl), detail),
  );
}

function stat(label: string, value: string, sub: string): HTMLElement {
  return h("div", { class: "stat" }, h("span", { class: "eyebrow", text: label }), h("strong", { class: "num", text: value }), h("span", { class: "hint", text: sub }));
}

function historyStat(): HTMLElement {
  const days = mergeYears(Object.values(app.data.history));
  const keys = Object.keys(days).sort();
  const pts = keys.slice(-30).map((k) => ({ k, v: days[k].total }));
  const el = h("div", { class: "stat stat-chart" }, h("span", { class: "eyebrow", text: "Andamento" }));
  if (pts.length < 2) { el.append(h("span", { class: "hint", text: "Il grafico compare dopo sincronizzazioni in giorni diversi." })); return el; }
  el.append(lineChart(pts, "Parole totali per giorno di sincronizzazione"));
  return el;
}

/** Piccolo grafico a linea in SVG, con etichette accessibili. */
function lineChart(pts: Array<{ k: string; v: number }>, label: string): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const W = 220, H = 48;
  const min = Math.min(...pts.map((p) => p.v)), max = Math.max(...pts.map((p) => p.v));
  const x = (i: number) => (i / (pts.length - 1)) * (W - 4) + 2;
  const y = (v: number) => H - 4 - ((v - min) / Math.max(1, max - min)) * (H - 8);
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "line-chart");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${label}: da ${fmtInt(pts[0].v)} (${fmtDayShort(new Date(pts[0].k))}) a ${fmtInt(pts[pts.length - 1].v)}`);
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" "));
  svg.append(path);
  const dot = document.createElementNS(NS, "circle");
  dot.setAttribute("cx", String(x(pts.length - 1)));
  dot.setAttribute("cy", String(y(pts[pts.length - 1].v)));
  dot.setAttribute("r", "2.5");
  svg.append(dot);
  return svg;
}

function chapterDetail(c: Doc<Chapter>, n: number, repaint: () => void): HTMLElement {
  const d = c.data;
  const save = (patch: Partial<Chapter>, msg?: string) => app.updateChapter(c.id, patch).then(() => { if (msg) toast(msg, "ok", 1600); repaint(); }).catch((e) => toast((e as Error).message, "crit"));
  const checklist = chapterChecklist(inputOf(d));
  const pct = chapterProgress(inputOf(d));

  const head = h("section", { class: "panel ch-head" },
    h("div", { class: "ch-head-top" },
      ring(pct, `Avanzamento del capitolo ${n}`, 56, 6),
      h("div", { class: "ch-head-title" },
        h("span", { class: "eyebrow", text: d.missing ? "Non più nel documento" : `Capitolo ${n}` }),
        h("h2", { text: d.title }),
      ),
    ),
    h("div", { class: "ch-head-fields" },
      h("label", { class: "field" }, h("span", { text: "Stato" }), select<ChapterStatus>(d.status, STATUS_ORDER.map((s) => [s, CHAPTER_STATUS[s].label]), (v) => save({ status: v, supervisorReviewed: v === "done" ? true : d.supervisorReviewed }, "Stato aggiornato"))),
      h("label", { class: "field" }, h("span", { text: "Obiettivo di parole" }), input(d.targetWords, { type: "number", min: "0", step: "250", placeholder: "Nessuno", onChange: (v) => save({ targetWords: numOrNull(v) }) })),
      h("label", { class: "check-line" }, (() => { const cb = h("input", { type: "checkbox", class: "check", checked: d.supervisorReviewed }); cb.addEventListener("change", () => save({ supervisorReviewed: cb.checked })); return cb; })(), "Rivisto dal relatore"),
    ),
    h("div", { class: "ch-words" },
      bar(d.targetWords ? d.words / d.targetWords : 0, d.status === "done"),
      h("span", { class: "num", text: d.targetWords ? `${fmtInt(d.words)} / ${fmtInt(d.targetWords)} parole` : `${fmtInt(d.words)} parole` }),
      h("span", { class: "origin origin-data" }, icon("file-text"), "dal documento"),
    ),
  );

  const how = panel({
    title: "Come si calcola l'avanzamento", icon: "info",
    body: h("ul", { class: "rows" }, checklist.map((it) => h("li", { class: "row" },
      h("span", { class: "row-main" }, h("span", { class: "row-title", text: it.label }), h("span", { class: "row-sub", text: `Peso ${it.weight} · ${it.detail}` })),
      h("span", { class: "row-meta" }, bar(it.value, it.value >= 1), h("span", { class: "num", text: `${Math.round(it.value * 100)}%` })),
    ))),
    flush: true,
  });

  // obiettivi
  const objList = h("ul", { class: "rows" });
  const addObj = input("", { placeholder: "Aggiungi un obiettivo e premi Invio" });
  addObj.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !addObj.value.trim()) return;
    e.preventDefault();
    save({ objectives: [...d.objectives, { id: Math.random().toString(36).slice(2, 10), text: addObj.value.trim().slice(0, 300), done: false }] });
  });
  for (const o of d.objectives) {
    const cb = h("input", { type: "checkbox", class: "check", checked: o.done, "aria-label": `Fatto: ${o.text}` });
    cb.addEventListener("change", () => save({ objectives: d.objectives.map((x) => (x.id === o.id ? { ...x, done: cb.checked } : x)) }));
    objList.append(h("li", { class: "row" }, cb, h("span", { class: "row-main" }, h("span", { class: "row-title" + (o.done ? " is-done" : ""), text: o.text })),
      button({ label: "Elimina obiettivo", icon: "trash", kind: "ghost", size: "sm", iconOnly: true, onClick: () => save({ objectives: d.objectives.filter((x) => x.id !== o.id) }) })));
  }
  const objectives = panel({
    title: "Obiettivi", icon: "target", count: d.objectives.length ? `${d.objectives.filter((o) => o.done).length}/${d.objectives.length}` : undefined,
    body: [d.objectives.length ? objList : h("p", { class: "empty-text pad", text: "Cosa deve dimostrare o coprire questo capitolo? Ogni obiettivo spuntato fa avanzare il capitolo." }), h("div", { class: "pad" }, addObj)],
    flush: true,
  });

  // commenti per sezione
  const open = d.comments.filter((x) => !x.resolved);
  const bySection = new Map<string, typeof open>();
  for (const cm of open) { const k = cm.sectionTitle || d.title; bySection.set(k, [...(bySection.get(k) ?? []), cm]); }
  const comments = panel({
    title: "Commenti del relatore", icon: "comment", count: open.length || undefined,
    body: open.length
      ? h("div", { class: "comments" }, [...bySection].map(([sec, list]) => h("div", { class: "comment-group" },
          h("h3", { class: "eyebrow", text: sec }),
          list.map((cm) => h("article", { class: "comment" },
            h("header", null, h("b", { text: cm.author }), cm.date ? h("span", { class: "hint", text: new Date(cm.date).toLocaleDateString("it-IT") }) : null),
            cm.quote ? h("blockquote", { text: cm.quote.slice(0, 280) }) : null,
            h("p", { text: cm.text }),
          )),
        )), h("span", { class: "origin origin-data pad" }, icon("file-text"), "dal documento, letti all'ultima sincronizzazione"))
      : h("p", { class: "empty-text pad", text: "Nessun commento aperto in questo capitolo. I commenti del documento compaiono qui, raggruppati per sezione." }),
    flush: true,
  });

  // sottosezioni
  const sections = d.sections.length ? panel({
    title: "Sezioni", icon: "list", count: d.sections.length,
    body: h("ul", { class: "rows" }, d.sections.map((s) => h("li", { class: "row", style: `padding-left:${12 + (s.level - 2) * 16}px` }, h("span", { class: "row-main" }, h("span", { class: "row-title", text: s.title })), h("span", { class: "row-meta num", text: fmtInt(s.words) })))),
    flush: true,
  }) : null;

  // storico del capitolo
  const days = mergeYears(Object.values(app.data.history));
  const pts = Object.keys(days).sort().slice(-30).map((k) => ({ k, v: days[k].byChapter[d.key] ?? 0 }));
  const history = pts.length >= 2 ? panel({ title: "Parole nel tempo", icon: "trend-up", body: h("div", { class: "pad" }, lineChart(pts, `Parole del capitolo ${n}`), h("div", { class: "spark-axis" }, h("span", { text: fmtDayShort(new Date(pts[0].k)) }), h("span", { text: dayKey(new Date()) === pts[pts.length - 1].k ? "oggi" : fmtDayShort(new Date(pts[pts.length - 1].k)) }))) }) : null;

  const notes = panel({ title: "Note", icon: "note", body: textarea(d.notes, { rows: 5, placeholder: "Appunti tuoi su questo capitolo. Si salvano quando esci dal campo.", onChange: (v) => save({ notes: v.slice(0, 20000) }, "Note salvate") }) });

  return h("div", { class: "stack" }, head, textPanel(c), comments, chapterReviewPanel(c.id, { onOpenAll: () => { filterChapter(c.id); location.hash = "#revisione"; } }), claimsPanel(c.id), chapterTechPanel(c.id, { onOpenAll: () => { location.hash = "#dati"; } }), materialsPanel(c.id), chapterSourcesPanel(c.id, () => { location.hash = "#fonti"; }), objectives, how, sections, history, notes);
}

/** Link al documento originale: si apre nella sua app (Google Docs, Word), mai modificato da qui. */
export function sourceLink(): { label: string; href?: string; open?: () => void } | null {
  const s = app.data.project?.source;
  if (!s) return null;
  if ((s.kind === "gdoc" || s.kind === "docx-drive") && s.fileId) {
    const url = s.kind === "gdoc" ? `https://docs.google.com/document/d/${encodeURIComponent(s.fileId)}/edit` : `https://drive.google.com/file/d/${encodeURIComponent(s.fileId)}/view`;
    return { label: s.kind === "gdoc" ? "Apri in Google Docs" : "Apri su Drive", href: url };
  }
  if (s.kind === "local" && s.localDir && s.localFile) {
    return { label: "Apri il file", open: async () => { const d = await cap("desktop"); if (!d?.shell) { toast("Il file si apre solo dall'app desktop.", "warn"); return; } d.shell.openPath(joinPath(s.localDir!, s.localFile!)).catch((e) => toast("Non riesco ad aprire il file: " + (e as Error).message, "crit")); } };
  }
  return null;
}

const textCache = new Map<string, { hash?: string; text: ChapterText | null }>();
let textOpen = (() => { try { return localStorage.getItem("tm.thesis.text") !== "0"; } catch { return true; } })();

/** Testo del capitolo in sola lettura, con i commenti del relatore accanto al paragrafo. */
function textPanel(c: Doc<Chapter>): HTMLElement {
  const d = c.data;
  const body = h("div", { class: "ch-text" });
  const link = sourceLink();
  const toggle = button({ label: textOpen ? "Nascondi" : "Mostra", size: "sm", kind: "ghost", icon: textOpen ? "chevron-down" : "chevron-right", onClick: () => { textOpen = !textOpen; try { localStorage.setItem("tm.thesis.text", textOpen ? "1" : "0"); } catch { /* facoltativo */ } p.replaceWith(textPanel(c)); } });
  toggle.setAttribute("aria-expanded", String(textOpen));
  const actions: Node[] = [];
  if (link) actions.push(linkButton(link));
  actions.push(toggle);
  const p = panel({ title: "Testo", icon: "file-text", actions, body, flush: true, cls: "ch-text-panel" });
  if (!textOpen) { body.remove(); return p; }
  const paint = (t: ChapterText | null) => {
    clear(body);
    if (!t) { body.append(h("p", { class: "empty-text pad", text: d.missing ? "Questo capitolo non è più nel documento." : "Il testo compare dopo la prossima sincronizzazione (Impostazioni → Rileggi tutto)." })); return; }
    if (!t.blocks.length) { body.append(h("p", { class: "empty-text pad", text: "Il capitolo è ancora vuoto." })); return; }
    const art = h("article", { class: "reader", lang: "it" });
    for (const b of t.blocks) {
      if (b.k === "h") { art.append(h(b.l && b.l >= 3 ? "h4" : "h3", { text: b.t })); continue; }
      const cms = (b.c ?? []).map((i) => d.comments[i]).filter(Boolean);
      const para = h("p", { class: cms.length ? "has-comment" : undefined }, markPassages(c.id, b.t));
      if (!cms.length) { art.append(para); continue; }
      art.append(h("div", { class: "reader-anchor" }, para, h("aside", { class: "reader-notes", "aria-label": "Commenti del relatore" }, cms.map((cm) => h("div", { class: "reader-note" }, h("b", { text: cm.author }), h("span", { text: cm.text }))))));
    }
    body.append(art, h("p", { class: "origin origin-data pad" }, icon("lock"), t.truncated ? "Sola lettura · testo tagliato per lunghezza: il resto è nel documento" : "Sola lettura · per modificare usa il documento originale"));
  };
  const cached = textCache.get(c.id);
  if (cached && cached.hash === d.textHash) paint(cached.text);
  else {
    body.append(h("div", { class: "pad" }, h("span", { class: "skel", style: "width:90%" }), h("span", { class: "skel", style: "width:75%;margin-top:8px" }), h("span", { class: "skel", style: "width:82%;margin-top:8px" })));
    app.store.get(app.p.chapterText(c.id)).then((raw) => {
      const t = raw && Array.isArray((raw as { blocks?: unknown }).blocks) ? (raw as unknown as ChapterText) : null;
      textCache.set(c.id, { hash: d.textHash, text: t });
      paint(t);
    }).catch((e) => { clear(body); body.append(h("p", { class: "empty-text pad", text: (e as Error).message })); });
  }
  return p;
}

export function linkButton(link: { label: string; href?: string; open?: () => void }): HTMLElement {
  if (link.href) return h("a", { class: "btn btn-ghost btn-sm", href: link.href, target: "_blank", rel: "noopener noreferrer" }, icon("arrow-up-right"), h("span", { text: link.label }));
  return button({ label: link.label, icon: "arrow-up-right", size: "sm", kind: "ghost", onClick: link.open });
}
