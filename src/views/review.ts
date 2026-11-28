/**
 * Revisione (F3): elenco delle segnalazioni con filtri, stati e storico; dialogo per avviare una
 * revisione; riquadro nel capitolo. Ogni segnalazione mostra solo il passaggio segnalato (dato
 * estratto), il giudizio di Claude (interpretazione) e la proposta (suggerimento), in tre stili.
 * Tastiera sulle schede: J/K per spostarsi, A accetta, X rifiuta, R risolta, U riapri, C copia.
 */
import { h, clear, append } from "../ui/dom";
import { icon } from "../icons";
import { panel, empty, button, chip, kbd, bar } from "../ui/widgets";
import { field, select, textarea, input } from "../ui/form";
import { openDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import {
  review, savePrefs, setStatus, runReview, stopReview, planReview, loadText, currentHashes, findingsOf, counts,
} from "../app/review";
import {
  KINDS, KIND_LABEL, SEVERITY_LABEL, STATUS_LABEL, filterFindings, sortFindings, isStale,
  type Finding, type FindingFilter, type FindingStatus, type ReviewKind, type Severity,
} from "../core/review";
import { shortCite } from "../core/sources";
import { chapterLabel } from "./plan";
import type { Doc } from "../data/store";

const pref = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const savePref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* facoltativo */ } };

const filter: FindingFilter = { chapterId: null, kind: null, severity: null, status: (pref("tm.rev.status", "active") as FindingFilter["status"]), q: "" };
let focusId: string | null = null;

/** Apre la Revisione già filtrata su un capitolo. */
export function filterChapter(id: string | null): void {
  filter.chapterId = id;
}

const STATUS_GLYPH: Record<FindingStatus, string> = { open: "circle-dashed", accepted: "circle-half", resolved: "check-circle", rejected: "x-circle" };
const SEV_GLYPH: Record<Severity, string> = { alta: "alert-circle", media: "alert-triangle", bassa: "info" };

function chapterOrder(id: string): number {
  const i = app.data.chapters.findIndex((c) => c.id === id);
  return i < 0 ? 999 : i;
}

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copiata`, "ok", 1500); } catch { toast("Copia non riuscita: seleziona il testo a mano.", "warn"); }
}

function act(id: string, status: FindingStatus) {
  focusId = id;
  setStatus(id, status).then(() => toast(`Segnalazione: ${STATUS_LABEL[status].toLowerCase()}`, "ok", 1300)).catch((e) => toast((e as Error).message, "crit"));
}

function statusLine(f: Finding): HTMLElement {
  return h("span", { class: `rv-status rv-st-${f.status}` }, icon(STATUS_GLYPH[f.status]), STATUS_LABEL[f.status]);
}

function historyBlock(f: Finding): HTMLElement | null {
  if (f.history.length < 2) return null;
  return h("details", { class: "rv-history" },
    h("summary", {}, `Storico (${f.history.length})`),
    h("ol", {}, f.history.map((e) => h("li", {},
      h("span", { class: "num", text: new Date(e.at).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) }),
      h("span", { text: STATUS_LABEL[e.status] + (e.note ? ` · ${e.note}` : "") })))));
}

/** Scheda di una segnalazione. `compact` nel riquadro del capitolo. */
export function findingCard(doc: Doc<Finding>, opts: { compact?: boolean; showChapter?: boolean } = {}): HTMLElement {
  const f = doc.data;
  const hashes = currentHashes(f.chapterId);
  const stale = !!hashes && isStale(f, hashes) && (f.status === "open" || f.status === "accepted");
  const sources = f.sourceIds.map((id) => app.data.sources.find((s) => s.id === id)).filter(Boolean);
  const done = f.status === "resolved" || f.status === "rejected";

  const actions = h("div", { class: "btn-row rv-actions" },
    f.status === "open" || f.status === "rejected" ? button({ label: "Accetta", icon: "check", size: "sm", kbd: opts.compact ? undefined : ["A"], onClick: () => act(doc.id, "accepted") }) : null,
    f.status !== "resolved" ? button({ label: "Risolta", icon: "check-circle", size: "sm", kind: f.status === "accepted" ? "primary" : "default", kbd: opts.compact ? undefined : ["R"], onClick: () => act(doc.id, "resolved") }) : null,
    f.status === "open" ? button({ label: "Rifiuta", icon: "close", size: "sm", kind: "ghost", kbd: opts.compact ? undefined : ["X"], onClick: () => act(doc.id, "rejected") }) : null,
    f.status !== "open" ? button({ label: "Riapri", icon: "restore", size: "sm", kind: "ghost", kbd: opts.compact ? undefined : ["U"], onClick: () => act(doc.id, "open") }) : null,
  );

  const card = h("article", {
    class: `rv-card sev-${f.severity}` + (done ? " is-done" : "") + (opts.compact ? " compact" : ""),
    tabindex: "0",
    dataset: { id: doc.id },
    "aria-label": `${SEVERITY_LABEL[f.severity]}, ${KIND_LABEL[f.kind]}: ${f.title}. ${STATUS_LABEL[f.status]}.`,
  },
    h("header", { class: "rv-head" },
      h("span", { class: `rv-sev sev-${f.severity}` }, icon(SEV_GLYPH[f.severity]), SEVERITY_LABEL[f.severity]),
      h("span", { class: "rv-kind", text: KIND_LABEL[f.kind] }),
      opts.showChapter ? h("span", { class: "rv-where", text: chapterLabel(f.chapterId) ?? "Capitolo rimosso" }) : null,
      f.section ? h("span", { class: "rv-where", text: f.section }) : null,
      h("span", { class: "spacer" }),
      stale ? h("span", { class: "rv-stale", title: "Il paragrafo è stato modificato o tolto dopo la segnalazione" }, icon("edit"), "Passaggio cambiato") : null,
      statusLine(f),
    ),
    h("h3", { class: "rv-title", text: f.title }),
    h("figure", { class: "rv-quote" + (f.verified ? "" : " unverified") },
      h("figcaption", { class: "origin origin-data" }, icon("quote"), f.verified ? "Dal testo della tesi" : "Passaggio non ritrovato alla lettera nel testo"),
      h("blockquote", { text: f.quote }),
    ),
    opts.compact && done ? null : h("div", { class: "interp rv-interp" },
      h("span", { class: "origin origin-interp" }, icon("chat"), "Interpretazione di Claude"),
      h("p", { text: f.problem }),
      f.why ? h("p", { class: "rv-why", text: f.why }) : null,
      sources.length ? h("div", { class: "rv-sources" }, sources.map((s) => chip(shortCite(s!.data), "sources"))) : null,
    ),
    f.proposal && !(opts.compact && done) ? h("div", { class: "suggestion rv-proposal" },
      h("div", { class: "rv-proposal-head" },
        h("span", { class: "origin origin-suggestion" }, icon("edit"), "Proposta: la applichi tu nel documento"),
        button({ label: "Copia", icon: "copy", size: "sm", kind: "ghost", onClick: () => void copy(f.proposal!, "Proposta") })),
      h("p", { text: f.proposal }),
    ) : null,
    actions,
    opts.compact ? null : historyBlock(f),
  );

  card.addEventListener("keydown", (e) => {
    if (e.target !== card || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const map: Record<string, FindingStatus> = { a: "accepted", x: "rejected", r: "resolved", u: "open" };
    if (map[k]) {
      e.preventDefault(); e.stopPropagation();
      // dopo l'azione il fuoco passa alla scheda successiva dell'elenco, come in una casella di posta
      const all = [...(card.parentElement?.querySelectorAll<HTMLElement>(".rv-card") ?? [])];
      const i = all.indexOf(card);
      const nextId = (all[i + 1] ?? all[i - 1])?.dataset.id ?? null;
      act(doc.id, map[k]);
      focusId = nextId;
      return;
    }
    if (k === "c" && f.proposal) { e.preventDefault(); e.stopPropagation(); void copy(f.proposal, "Proposta"); return; }
    if (k === "j" || k === "k" || e.key === "ArrowDown" || e.key === "ArrowUp") {
      const all = [...(card.parentElement?.querySelectorAll<HTMLElement>(".rv-card") ?? [])];
      const i = all.indexOf(card) + (k === "j" || e.key === "ArrowDown" ? 1 : -1);
      if (all[i]) { e.preventDefault(); e.stopPropagation(); all[i].focus(); focusId = all[i].dataset.id ?? null; }
    }
  });
  card.addEventListener("focus", () => (focusId = doc.id));
  return card;
}

function runBanner(): HTMLElement | null {
  const r = review.run;
  if (r.running) {
    return h("div", { class: "notice rv-run", dataset: { kind: "info" }, role: "status" },
      h("span", { class: "spinner" }),
      h("div", { class: "stack-sm grow" },
        h("span", { text: `Revisione in corso: ${r.label} · richiesta ${Math.min(r.done + 1, r.total)} di ${r.total}${r.found ? ` · ${r.found} segnalazioni nuove` : ""}` }),
        bar(r.total ? r.done / r.total : 0)),
      button({ label: "Interrompi", size: "sm", onClick: stopReview }));
  }
  if (r.error) return h("div", { class: "notice", dataset: { kind: "crit" }, role: "alert" }, icon("alert-circle"), h("span", { text: r.error }));
  if (r.finishedAt && Date.now() - r.finishedAt < 10 * 60_000) {
    const text = r.label || (r.found ? `Revisione completata: ${r.found} segnalazioni nuove.` : "Revisione completata: nessun problema nuovo nei paragrafi riletti.");
    return h("div", { class: "notice", dataset: { kind: "ok" }, role: "status" }, icon("check-circle"), h("span", { text }));
  }
  return null;
}

export function renderReview(root: HTMLElement, opts: { onGoThesis: () => void }): void {
  clear(root);
  const live = app.data.chapters.filter((c) => !c.data.missing);
  const banner = runBanner();
  if (banner) root.append(banner);

  if (!live.length) {
    root.append(h("section", { class: "panel" }, empty({
      icon: "review",
      title: "Ancora niente da rivedere",
      text: "La revisione lavora sui capitoli letti dal documento della tesi. Sincronizza la tesi: poi potrai far rileggere a Claude un capitolo o la tesi intera.",
      action: button({ label: "Vai alla Tesi", icon: "thesis", onClick: opts.onGoThesis }),
    })));
    return;
  }

  // testi per riconoscere i passaggi cambiati (letti una volta, poi dalla cache)
  const missing = [...new Set(review.findings.map((f) => f.data.chapterId))].filter((id) => !review.texts.has(id));
  if (missing.length) void Promise.all(missing.map((id) => loadText(id))).then(() => app.emit());

  const c = counts();
  const stats = h("div", { class: "rv-stats", role: "group", "aria-label": "Riepilogo delle segnalazioni" },
    ([
      ["active", "Attive", c.open + c.accepted, c.openHigh ? `${c.openHigh} gravi da valutare` : "nessuna grave da valutare"],
      ["open", "Da valutare", c.open, ""],
      ["accepted", "Accettate", c.accepted, "da correggere nel documento"],
      ["resolved", "Risolte", c.resolved, ""],
      ["rejected", "Rifiutate", c.rejected, "non verranno riproposte"],
    ] as Array<[FindingFilter["status"], string, number, string]>).map(([st, label, n, hint]) =>
      h("button", { type: "button", class: "rv-stat", "aria-pressed": String(filter.status === st), onclick: () => { filter.status = st; savePref("tm.rev.status", String(st)); app.emit(); } },
        h("span", { class: "rv-stat-n num", text: String(n) }),
        h("span", { class: "rv-stat-l", text: label }),
        hint ? h("span", { class: "rv-stat-h" + (st === "active" && c.openHigh ? " crit" : ""), text: hint }) : null)));

  const chSel = select(filter.chapterId ?? "", [["", "Tutti i capitoli"], ...live.map((x) => [x.id, chapterLabel(x.id) ?? x.data.title] as [string, string])], (v) => { filter.chapterId = v || null; app.emit(); });
  chSel.setAttribute("aria-label", "Filtra per capitolo");
  const kindSel = select(filter.kind ?? "", [["", "Tutti i tipi"], ...KINDS.map((k) => [k, KIND_LABEL[k]] as [string, string])], (v) => { filter.kind = (v || null) as ReviewKind | null; app.emit(); });
  kindSel.setAttribute("aria-label", "Filtra per tipo");
  const sevSel = select(filter.severity ?? "", [["", "Ogni gravità"], ["alta", "Gravi"], ["media", "Medie"], ["bassa", "Lievi"]], (v) => { filter.severity = (v || null) as Severity | null; app.emit(); });
  sevSel.setAttribute("aria-label", "Filtra per gravità");
  const q = input(filter.q ?? "", { placeholder: "Cerca nelle segnalazioni", onChange: (v) => { filter.q = v; app.emit(); } });
  q.setAttribute("aria-label", "Cerca nelle segnalazioni");
  q.classList.add("rv-search");

  const startBtn = button({ label: "Avvia una revisione", icon: "review", kind: "primary", size: "sm", onClick: () => openReviewDialog(filter.chapterId ? [filter.chapterId] : null) });
  startBtn.disabled = !review.canSample || review.run.running;
  if (!review.canSample) startBtn.title = "Claude non è disponibile in questa vista";

  const list = sortFindings(filterFindings(review.findings, filter), chapterOrder);
  const listEl = h("div", { class: "rv-list" }, list.map((d) => findingCard(d, { showChapter: !filter.chapterId })));

  append(root, [
    stats,
    h("div", { class: "toolbar rv-toolbar" }, chSel, kindSel, sevSel, q, h("span", { class: "spacer" }), startBtn),
    !review.canSample ? h("div", { class: "notice", dataset: { kind: "warn" } }, icon("plug-off"), h("span", { text: "Claude non è disponibile in questa vista: puoi gestire le segnalazioni esistenti, ma non avviare nuove revisioni." })) : null,
    list.length ? listEl : h("section", { class: "panel" }, review.findings.length
      ? empty({ icon: "filter", title: "Nessuna segnalazione con questi filtri", text: "Cambia i filtri o guarda tutte le segnalazioni, comprese quelle risolte e rifiutate.", action: button({ label: "Mostra tutte", onClick: () => { Object.assign(filter, { chapterId: null, kind: null, severity: null, status: null, q: "" }); app.emit(); } }) })
      : empty({ icon: "review", title: "Nessuna revisione ancora", text: "Scegli uno o più capitoli e i tipi di revisione. Claude rilegge i paragrafi e segnala solo i passaggi che hanno un problema; la volta dopo rilegge solo ciò che hai cambiato. Le correzioni le fai tu nel documento.", action: review.canSample ? button({ label: "Avvia una revisione", icon: "review", kind: "primary", onClick: () => openReviewDialog(null) }) : undefined })),
    list.length ? h("p", { class: "hint rv-keys" }, "Sulla scheda selezionata: ", kbd("J"), " ", kbd("K"), " per spostarti, ", kbd("A"), " accetta, ", kbd("R"), " risolta, ", kbd("X"), " rifiuta, ", kbd("U"), " riapri, ", kbd("C"), " copia la proposta.") : null,
  ]);
  if (focusId) {
    const el = listEl.querySelector<HTMLElement>(`[data-id="${CSS.escape(focusId)}"]`);
    if (el && root.isConnected) requestAnimationFrame(() => el.focus({ preventScroll: true }));
  }
}

/** Dialogo per avviare una revisione: capitoli, tipi, modalità, linee guida, stima. */
export function openReviewDialog(preselect: string[] | null): void {
  const live = app.data.chapters.filter((c) => !c.data.missing);
  const chosen = new Set(preselect ?? live.map((c) => c.id));
  const kinds = new Set<ReviewKind>(review.prefs.kinds);
  let full = false;
  let guidelines = review.prefs.guidelines;
  const estimate = h("p", { class: "hint", role: "status" });
  let seq = 0;
  const refresh = async () => {
    const mine = ++seq;
    estimate.textContent = "Conto i paragrafi da rileggere…";
    const plan = await planReview([...chosen], [...kinds], full).catch(() => []);
    if (mine !== seq) return;
    const n = plan.reduce((a, p) => a + p.toReview, 0);
    const noText = plan.filter((p) => !p.paras).length;
    estimate.textContent = !chosen.size ? "Scegli almeno un capitolo." : !kinds.size ? "Scegli almeno un tipo di revisione."
      : n === 0 ? `Nessun paragrafo nuovo o modificato dall'ultima revisione${noText ? `; ${noText} capitoli senza testo (sincronizza la tesi)` : ""}. Scegli «Tutto da capo» per rileggere comunque.`
      : `Claude rileggerà ${n} paragrafi in ${plan.filter((p) => p.toReview).length} capitoli${noText ? `; ${noText} senza testo` : ""}.${kinds.has("tecnica") ? " La revisione tecnica usa il livello più accurato di Claude." : ""}`;
    ok.disabled = !n;
  };

  const chList = h("div", { class: "rv-pick" }, live.map((c) => {
    const cb = h("input", { type: "checkbox", class: "check", checked: chosen.has(c.id) });
    cb.addEventListener("change", () => { if (cb.checked) chosen.add(c.id); else chosen.delete(c.id); void refresh(); });
    const n = counts(c.id);
    return h("label", { class: "check-line" }, cb, h("span", { class: "grow", text: chapterLabel(c.id) ?? c.data.title }), n.open ? h("span", { class: "hint num", text: `${n.open} da valutare` }) : null);
  }));
  const kindList = h("div", { class: "rv-pick rv-kinds" }, KINDS.map((k) => {
    const cb = h("input", { type: "checkbox", class: "check", checked: kinds.has(k) });
    cb.addEventListener("change", () => { if (cb.checked) kinds.add(k); else kinds.delete(k); void refresh(); });
    return h("label", { class: "check-line" }, cb, KIND_LABEL[k]);
  }));
  const mode = select("inc", [["inc", "Solo paragrafi nuovi o modificati"], ["full", "Tutto da capo"]], (v) => { full = v === "full"; void refresh(); });
  const gl = textarea(guidelines, { rows: 4, placeholder: "Per esempio: terza persona impersonale; unità del Sistema Internazionale; citazioni autore-anno; massimo 30 pagine per capitolo.", onChange: (v) => { guidelines = v; } });
  gl.addEventListener("input", () => { guidelines = gl.value; });

  const ok = button({ label: "Avvia", icon: "review", kind: "primary", onClick: () => {
    void savePrefs({ kinds: [...kinds], guidelines: guidelines.trim() });
    review.prefs = { ...review.prefs, kinds: [...kinds], guidelines: guidelines.trim() };
    const ids = live.map((c) => c.id).filter((id) => chosen.has(id));
    d.close();
    void runReview(ids, [...kinds], full);
  } });
  ok.disabled = true;
  const d = openDialog({
    title: "Avvia una revisione",
    wide: true,
    body: [
      h("p", { class: "hint", text: "Claude rilegge i paragrafi e segnala solo i passaggi con un problema, con una proposta che applichi tu nel documento. L'app non modifica mai la tesi." }),
      h("div", { class: "rv-dialog-grid" },
        field("Capitoli", chList),
        h("div", { class: "stack-sm" }, field("Tipi di revisione", kindList), field("Cosa rileggere", mode)),
      ),
      field("Linee guida dell'ateneo o del relatore", gl, { hint: "Servono per il tipo «Linee guida». Restano salvate per le prossime revisioni." }),
      estimate,
    ],
    foot: [button({ label: "Annulla", kind: "ghost", onClick: () => d.close() }), ok],
  });
  gl.addEventListener("change", () => void refresh());
  void refresh();
}

/** Riquadro «Revisione» nel dettaglio del capitolo. */
export function chapterReviewPanel(chapterId: string, opts: { onOpenAll: () => void }): HTMLElement {
  if (!review.texts.has(chapterId)) void loadText(chapterId).then((t) => { if (t) app.emit(); });
  const all = findingsOf(chapterId);
  const active = sortFindings(all.filter((f) => f.data.status === "open" || f.data.status === "accepted"), chapterOrder);
  const n = counts(chapterId);
  const actions = [
    button({ label: "Rivedi", icon: "review", size: "sm", onClick: () => openReviewDialog([chapterId]) }),
    all.length ? button({ label: "Tutte", size: "sm", kind: "ghost", onClick: opts.onOpenAll }) : null,
  ].filter(Boolean) as Node[];
  if (!review.canSample || review.run.running) (actions[0] as HTMLButtonElement).disabled = true;
  const body = active.length
    ? h("div", { class: "rv-list compact" }, active.slice(0, 4).map((d) => findingCard(d, { compact: true })), active.length > 4 ? h("p", { class: "hint", text: `Altre ${active.length - 4} nella sezione Revisione.` }) : null)
    : h("p", { class: "empty-text", text: all.length ? `Nessuna segnalazione aperta: ${n.resolved} risolte, ${n.rejected} rifiutate.` : "Nessuna revisione per questo capitolo. Claude segnala solo i passaggi con un problema; le correzioni le fai tu nel documento." });
  return panel({ title: "Revisione", icon: "review", count: n.open + n.accepted || undefined, actions, body });
}

/**
 * Testo di un paragrafo con i passaggi segnalati (attivi e ritrovati alla lettera) evidenziati.
 * Solo presentazione: il testo resta quello letto dal documento.
 */
export function markPassages(chapterId: string, text: string): Array<Node | string> {
  const active = findingsOf(chapterId).filter((f) => f.data.verified && (f.data.status === "open" || f.data.status === "accepted"));
  if (!active.length) return [text];
  const low = text.toLowerCase();
  const spans: Array<{ a: number; b: number; f: Finding }> = [];
  for (const { data: f } of active) {
    const a = low.indexOf(f.quote.toLowerCase());
    if (a < 0 || spans.some((s) => a < s.b && a + f.quote.length > s.a)) continue;
    spans.push({ a, b: a + f.quote.length, f });
  }
  if (!spans.length) return [text];
  spans.sort((x, y) => x.a - y.a);
  const out: Array<Node | string> = [];
  let i = 0;
  for (const s of spans) {
    if (s.a > i) out.push(text.slice(i, s.a));
    out.push(h("mark", { class: `rv-mark sev-${s.f.severity}`, title: `${SEVERITY_LABEL[s.f.severity]} · ${KIND_LABEL[s.f.kind]}: ${s.f.title}` }, text.slice(s.a, s.b)));
    i = s.b;
  }
  if (i < text.length) out.push(text.slice(i));
  return out;
}
