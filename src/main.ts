import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/app.css";
import "./styles/review.css";
import "./styles/assistant.css";
import "./styles/supervisor.css";
import "./styles/glossary.css";
import "./styles/defense.css";
import { h, clear } from "./ui/dom";
import { createShell, ROUTES, type Route } from "./ui/shell";
import { register, unregisterGroup } from "./ui/commands";
import { installShortcuts } from "./ui/shortcuts";
import { applyTheme, getThemePref, toggleTheme } from "./ui/theme";
import { toast } from "./ui/toast";
import { button, skeletonRows } from "./ui/widgets";
import { icon } from "./icons";
import { renderToday } from "./views/today";
import { openMaterialDialog } from "./views/materials";
import { materialState } from "./core/materials";
import { renderWizard } from "./views/wizard";
import { renderThesis, selectChapter, sourceLink, linkButton } from "./views/thesis";
import { renderPlan, openTask } from "./views/plan";
import { renderSettings } from "./views/settings";
import { renderSources, openAddDialog, openExport, selectSource } from "./views/sources";
import { renderStart } from "./views/start";
import { renderReview, openReviewDialog, filterChapter } from "./views/review";
import { initReview, counts as reviewCounts, review } from "./app/review";
import { toggleAssistant, openAssistant, setAssistantContext } from "./views/assistant";
import { aiLogText } from "./app/assistant";
import { renderSupervisor, renderSharedView, openMeetingDialog, whenLabel } from "./views/supervisor";
import { renderGlossary, openEntryDialog, openFormulaDialog, setGlossarySample } from "./views/glossary";
import { initGlossary, gl } from "./app/glossary";
import { renderDefense, setDefenseSample } from "./views/defense";
import { initDefense, def } from "./app/defense";
import { initSupervisor, nextMeeting, pendingActions, readShared, sup } from "./app/supervisor";
import { selectedChapter } from "./views/thesis";
import { logAi } from "./app/aiLog";
import { demoToday, demoSuggestion } from "./views/demo";
import { app } from "./app/state";
import { runSync, onSyncStatus, syncStatus, getManualFile, setManualFile } from "./app/sync";
import { buildToday, summaryFor } from "./app/todayModel";
import { cap } from "./runtime/caps";
import { SUGGEST_INSTRUCTIONS, parseSuggestion, summaryKey } from "./core/summary";
import { fmtWeekday, fmtDayLong, ago } from "./core/format";
import { SCHEMA_VERSION, type Project } from "./data/schema";
import type { SharedStatus } from "./core/supervisor";
import { ACCEPT } from "./sources/adapters";
import appIconSvg from "./icons/app-icon.svg?raw";

applyTheme(getThemePref());

const shell = createShell({ onNavigate: (r) => go(r), onToggleTheme: toggleTheme });
document.getElementById("app")!.replaceWith(shell.root);

let route: Route = "home";
/** Procedura guidata aperta (primo avvio o modifica da Impostazioni). */
let wizard: null | { only?: Array<"thesis" | "source" | "folder"> } = null;
let canSuggest = false;
/** Vista del relatore: chi non è il proprietario e trova uno stato condiviso vede solo quello. */
let sharedView: SharedStatus | null = null;

function go(r: Route) {
  route = r;
  wizard = app.data.project?.setupDone ? null : wizard;
  if (location.hash !== `#${r}`) history.replaceState(null, "", `#${r}`);
  render(true);
}

/** Non ridisegnare mentre si scrive in un campo: si aggiorna all'uscita dal campo. */
function typing(): boolean {
  const a = document.activeElement;
  return !!a && shell.content.contains(a) && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT");
}
let pendingRender = false;
shell.content.addEventListener("focusout", () => { if (pendingRender) setTimeout(() => { if (!typing()) { pendingRender = false; render(); } }, 0); });

function render(navigated = false) {
  if (!navigated && (typing() || document.querySelector(".scrim"))) { pendingRender = true; return; }
  const c = shell.content;
  const scroll = c.scrollTop;
  shell.setRoute(route);
  clear(c);
  if (navigated) { c.style.animation = "none"; void c.offsetWidth; c.style.animation = ""; }
  const d = app.data;
  shell.setProjectName(d.project?.title ? short(d.project.title, 34) : "Thesis Manager");
  paintSync();
  if (sharedView) {
    shell.setHeader("Stato della tesi", "Sola lettura");
    shell.setProjectName(sharedView.title ? short(sharedView.title, 34) : "Thesis Manager");
    const host = h("div", { class: "page page-narrow" });
    c.append(host);
    renderSharedView(host, sharedView, { onUseApp: () => { sharedView = null; shell.root.classList.remove("shared-mode"); render(true); } });
    return;
  }

  if (d.loading) {
    shell.setHeader(ROUTES.find((x) => x.id === route)?.label ?? "Impostazioni");
    c.append(h("section", { class: "panel" }, skeletonRows(5)));
    return;
  }
  if (d.error) c.append(h("div", { class: "notice", dataset: { kind: "crit" } }, icon("alert-circle"), h("span", { text: d.error })));
  if (!d.persistent) c.append(h("div", { class: "notice", dataset: { kind: "warn" } }, icon("info"), h("span", { text: "Il database non è disponibile in questa vista: quello che fai resta solo finché la finestra è aperta. Apri l'app da claude.ai o dall'app desktop per salvare." })));

  const needsSetup = !d.project?.setupDone;
  if (needsSetup || wizard) {
    shell.setHeader(needsSetup ? "Benvenuto" : "Impostazioni", needsSetup ? "Prepariamo Thesis Manager" : undefined);
    const host = h("div");
    c.append(host);
    void renderWizard(host, {
      only: wizard?.only,
      onCancel: needsSetup ? undefined : () => { wizard = null; render(true); },
      onDone: async (p: Project, startSync: boolean) => {
        const wasSetup = !needsSetup;
        wizard = null;
        try {
          await app.saveProject({ ...p, setupDone: true, schemaVersion: SCHEMA_VERSION });
        } catch (e) { toast((e as Error).message, "crit"); }
        if (!wasSetup) route = p.source ? "home" : "avvio";
        render(true);
        if (startSync) void doSync(true);
      },
    });
    return;
  }

  if (route === "home") renderHome(c);
  else if (route === "tesi") {
    shell.setHeader("Tesi", d.project?.title ? short(d.project.title, 60) : undefined, [syncButton()]);
    const host = h("div", { class: "page" });
    c.append(host);
    renderThesis(host, { onSync: () => void doSync(), onSetup: () => editSetup(["source"]) });
  } else if (route === "fonti") {
    const n = d.sources.length;
    shell.setHeader("Fonti", n ? `${n} in biblioteca` : undefined, [
      button({ label: "Esporta", icon: "download", size: "sm", kind: "ghost", wideLabel: true, onClick: () => openExport(d.sources.map((s) => s.data)) }),
      button({ label: "Aggiungi", icon: "plus", size: "sm", kind: "primary", wideLabel: true, onClick: () => openAddDialog() }),
    ]);
    const host = h("div", { class: "page" });
    c.append(host);
    renderSources(host, { repaint: () => render() });
  } else if (route === "revisione") {
    const n = reviewCounts();
    shell.setHeader("Revisione", n.open ? `${n.open} segnalazioni da valutare` : undefined);
    const host = h("div", { class: "page page-narrow" });
    c.append(host);
    renderReview(host, { onGoThesis: () => go("tesi") });
  } else if (route === "relatore") {
    const nm = nextMeeting();
    shell.setHeader("Relatore", nm ? `Prossimo incontro ${whenLabel(nm.data.when, false)}` : undefined, [button({ label: "Nuovo incontro", icon: "plus", size: "sm", kind: "primary", wideLabel: true, onClick: () => openMeetingDialog(null) })]);
    const host = h("div", { class: "page page-narrow" });
    c.append(host);
    renderSupervisor(host);
  } else if (route === "dati") {
    shell.setHeader("Dati tecnici", gl.entries.length ? `${gl.entries.length} voci nel glossario` : "Glossario, formule e unità");
    const host = h("div", { class: "page page-narrow" });
    c.append(host);
    renderGlossary(host, { onGoThesis: () => go("tesi") });
  } else if (route === "discussione") {
    const n = def.questions.length;
    shell.setHeader("Discussione", n ? `${def.questions.filter((q) => q.data.ready).length} domande pronte su ${n}` : "Presentazione e domande della commissione");
    const host = h("div", { class: "page page-narrow" });
    c.append(host);
    renderDefense(host);
  } else if (route === "avvio") {
    shell.setHeader("Sto iniziando la tesi", "Indice, fonti e piano come proposte");
    const host = h("div", { class: "page page-narrow" });
    c.append(host);
    renderStart(host, {
      repaint: () => render(),
      go: (r) => go(r),
      useDoc: (f) => {
        void app.saveProject({ source: { kind: "gdoc", fileId: f.id, fileName: f.title, mimeType: "application/vnd.google-apps.document" } }).then(() => { go("tesi"); void doSync(true); });
      },
    });
  } else if (route === "piano") {
    const open = d.tasks.filter((t) => t.data.status !== "done").length;
    shell.setHeader("Piano", open ? `${open} attività aperte` : undefined);
    const host = h("div", { class: "page" });
    c.append(host);
    renderPlan(host);
  } else {
    shell.setHeader("Impostazioni");
    const host = h("div", { class: "page" });
    c.append(host);
    renderSettings(host, { onSync: (f) => void doSync(f), onEdit: editSetup, onDeleted: () => { wizard = null; go("home"); } });
  }
  if (!navigated) c.scrollTop = scroll;
}

function renderHome(c: HTMLElement) {
  const d = app.data;
  const now = new Date();
  const link = sourceLink();
  shell.setHeader("Home", `${fmtWeekday(now)} ${fmtDayLong(now)}`, [link ? linkButton(link) : null, syncButton()].filter(Boolean) as Node[]);
  const body = h("div", { class: "page" });
  c.append(body);
  if (d.project?.source?.kind === "manual" && !getManualFile()) {
    const fi = h("input", { type: "file", accept: ACCEPT, class: "sr-only", id: "manual-file" });
    fi.addEventListener("change", () => { const f = fi.files?.[0]; if (f) { setManualFile(f); void doSync(true); } });
    body.append(h("div", { class: "notice", dataset: { kind: "info" } }, icon("upload"), h("span", { text: "Per aggiornare i conteggi carica l'ultima versione del file della tesi." }), h("label", { class: "btn btn-sm", for: "manual-file", tabindex: "0" }, "Scegli il file"), fi));
  }
  if (!d.chapters.length && !d.start?.proposal) {
    body.append(h("section", { class: "panel start-card suggestion" },
      h("div", { class: "start-card-body" },
        h("span", { class: "start-card-icon" }, icon("flag")),
        h("div", { class: "stack-sm grow" },
          h("h2", { class: "start-card-title", text: "Stai iniziando la tesi?" }),
          h("p", { class: "empty-text", text: "Descrivi argomento e obiettivo e aggiungi la documentazione che hai: Claude propone un indice e le ricerche da fare, le fonti arrivano dai registri e l'app calcola il piano a ritroso dalla consegna." }),
        ),
        button({ label: "Inizia", icon: "chevron-right", kind: "primary", onClick: () => go("avvio") }),
      )));
  }
  const staleMats = d.materials.filter((m) => materialState(m.data) === "stale");
  if (staleMats.length) {
    const first = staleMats[0].data;
    const n = d.chapters.filter((c) => !c.data.missing).findIndex((c) => c.id === first.chapterId) + 1;
    const text = staleMats.length === 1
      ? `«${first.title}» è cambiato dopo l'ultima volta che l'hai messo nella tesi${n > 0 ? ` (capitolo ${n})` : ""}.`
      : `${staleMats.length} grafici o tabelle sono cambiati dopo l'ultima volta che li hai messi nella tesi.`;
    body.append(h("div", { class: "notice", dataset: { kind: "warn" } }, icon("chart"), h("span", { text }),
      button({ label: "Vedi", size: "sm", onClick: () => { if (first.chapterId) selectChapter(first.chapterId); go("tesi"); } })));
  }
  const rc = reviewCounts();
  if (rc.openHigh) {
    body.append(h("div", { class: "notice", dataset: { kind: "crit" } }, icon("review"),
      h("span", { text: rc.openHigh === 1 ? "Una segnalazione grave della revisione è ancora da valutare." : `${rc.openHigh} segnalazioni gravi della revisione sono ancora da valutare.` }),
      button({ label: "Vedi", size: "sm", onClick: () => { filterChapter(null); go("revisione"); } })));
  }
  const nm = nextMeeting();
  if (nm && nm.data.when.slice(0, 10) <= new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)) {
    const pend = pendingActions().length;
    body.append(h("div", { class: "notice", dataset: { kind: "info" } }, icon("supervisor"),
      h("span", { text: `Incontro con il relatore ${whenLabel(nm.data.when, false)}${pend ? ` · ${pend} azioni concordate ancora aperte` : ""}.${nm.data.briefing ? "" : " Prepara il briefing."}` }),
      button({ label: "Apri", size: "sm", onClick: () => go("relatore") })));
  }
  const todayHost = h("div", { class: "stack" });
  body.append(todayHost);
  const model = buildToday(d, now, canSuggest);
  for (const m of sup.meetings) if (m.data.when.slice(0, 10) >= model.today) model.deadlines.push({ date: m.data.when.slice(0, 10), label: m.data.title ? `Relatore · ${m.data.title}` : "Incontro con il relatore", kind: "relatore" });
  model.deadlines.sort((x, y) => x.date.localeCompare(y.date));
  renderToday(todayHost, model, {
    onSuggest: suggest,
    onToggleTask: (id, done) => {
      const t = d.tasks.find((x) => x.id === id);
      if (!t) return;
      app.saveTask(id, { ...t.data, status: done ? "done" : "todo", doneAt: done ? new Date().toISOString() : null }).then(() => toast(done ? "Attività completata" : "Attività riaperta", "ok", 1500)).catch((e) => toast((e as Error).message, "crit"));
    },
    onOpenChapter: (id) => { selectChapter(id); go("tesi"); },
    onAddTask: () => openTask(null),
  });
}

function syncButton(): HTMLButtonElement {
  const busy = syncStatus.phase !== "idle";
  const b = button({ label: busy ? "Sincronizzo…" : "Sincronizza", icon: "sync", size: "sm", wideLabel: true, onClick: () => void doSync() });
  b.disabled = busy || !app.data.project?.source;
  if (busy) b.classList.add("is-busy");
  return b;
}

const PHASE: Record<string, string> = { checking: "Controllo le modifiche…", reading: "Leggo il documento…", saving: "Aggiorno i capitoli…", backup: "Salvo il backup…" };
function paintSync() {
  const d = app.data;
  if (syncStatus.phase !== "idle") return shell.setSync({ tone: "warn", text: PHASE[syncStatus.phase] });
  if (d.sync.lastError) return shell.setSync({ tone: "crit", text: "Ultima sincronizzazione non riuscita" });
  if (d.sync.lastSyncAt) return shell.setSync({ tone: "ok", text: `Sincronizzato ${ago(Date.now() - Date.parse(d.sync.lastSyncAt))}` });
  shell.setSync({ tone: "idle", text: d.project?.source ? "Non ancora sincronizzato" : "Nessuna sorgente scelta" });
}
setInterval(paintSync, 60_000);
onSyncStatus(() => { paintSync(); const b = shell.root.querySelector<HTMLButtonElement>(".topbar-actions button.btn"); if (b && route !== "piano") { const nb = syncButton(); b.replaceWith(nb); } });

async function doSync(force = false) {
  if (!app.data.project?.source) { toast("Scegli prima la sorgente della tesi in Impostazioni.", "warn"); return; }
  try {
    toast(await runSync(force), "ok");
  } catch (e) {
    toast((e as Error).message, "crit", 7000);
  }
}

async function suggest() {
  const sample = await cap("sample");
  if (!sample) throw new Error("Claude non disponibile");
  const now = new Date();
  const summary = summaryFor(app.data, now);
  const key = summaryKey(summary);
  const prev = app.data.suggestion;
  if (prev && prev.inputHash === key && now.getTime() - prev.at < 6 * 3_600_000) return { items: prev.items, at: prev.at };
  try {
    const v = await sample.json(`${SUGGEST_INSTRUCTIONS}\n\nRiepilogo:\n${summary}`, { modelTier: "default" });
    const items = parseSuggestion(v);
    if (!items.length) throw new Error("Risposta vuota");
    void logAi({ kind: "priorita", what: items.map((x) => x.title).join("; "), tier: "default", inChars: summary.length, outChars: JSON.stringify(v).length });
    const s = { schemaVersion: SCHEMA_VERSION, items, at: Date.now(), inputHash: key };
    await app.saveSuggestion(s).catch(() => undefined);
    return { items, at: s.at };
  } catch (e) {
    const code = (e as { code?: string }).code;
    toast(code === "rate_limited" ? "Limite d'uso di Claude raggiunto: riprova più tardi." : code === "not_granted" ? "Claude non è autorizzato in questa vista." : "Claude non ha risposto: riprova tra poco.", "warn", 5000);
    throw e;
  }
}

function editSetup(only: Array<"thesis" | "source" | "folder">) {
  wizard = { only };
  render(true);
}

const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/* ---------- comandi ---------- */
register(
  ...ROUTES.map((r) => ({ id: `go.${r.id}`, label: `Vai a ${r.label}`, group: "Vai a" as const, icon: r.icon, keys: r.keys, run: () => go(r.id) })),
  { id: "go.impostazioni", label: "Vai a Impostazioni", group: "Vai a", icon: "settings", keys: ["G", "I"], run: () => go("impostazioni") },
  { id: "task.new", label: "Nuova attività", group: "Azioni", icon: "plus", keys: ["N"], enabled: () => !!app.data.project?.setupDone, run: () => openTask(null) },
  { id: "sync", label: "Sincronizza ora", group: "Azioni", icon: "sync", keys: ["S"], enabled: () => !!app.data.project?.source, run: () => doSync() },
  { id: "sync.force", label: "Rileggi tutto il documento", group: "Azioni", icon: "restore", enabled: () => !!app.data.project?.source, run: () => doSync(true) },
  { id: "suggest", label: "Suggerisci le priorità di oggi", group: "Azioni", icon: "compass", enabled: () => canSuggest, run: () => { go("home"); setTimeout(() => (document.querySelector(".suggestion .btn-primary") as HTMLButtonElement | null)?.click(), 50); } },
  { id: "source", label: "Cambia la sorgente della tesi", group: "Azioni", icon: "sources", run: () => editSetup(["source"]) },
  { id: "material", label: "Collega un grafico o una tabella", group: "Azioni", icon: "chart", keywords: "foglio excel csv immagine figura", run: () => openMaterialDialog(null) },
  { id: "source.add", label: "Aggiungi una fonte", group: "Azioni", icon: "sources", keywords: "pdf doi articolo openalex crossref bibliografia", enabled: () => !!app.data.project?.setupDone, run: () => { go("fonti"); openAddDialog(); } },
  { id: "source.export", label: "Esporta la bibliografia (BibTeX, RIS)", group: "Azioni", icon: "download", keywords: "bib ris zotero", enabled: () => app.data.sources.length > 0, run: () => openExport(app.data.sources.map((s) => s.data)) },
  { id: "review.start", label: "Avvia una revisione", group: "Azioni", icon: "review", keywords: "rivedi controlla errori linguistica tecnica coerenza citazioni linee guida", enabled: () => review.canSample && !review.run.running && app.data.chapters.length > 0, run: () => openReviewDialog(null) },
  { id: "assistant", label: "Apri o chiudi l'assistente", group: "Azioni", icon: "chat", keys: ["Mod", "I"], keywords: "claude chiedi domanda aiuto", enabled: () => !!app.data.project?.setupDone, run: toggleAssistant },
  { id: "assistant.outline", label: "Proponi una scaletta per un capitolo", group: "Azioni", icon: "list", keywords: "assistente struttura indice sezioni", enabled: () => review.canSample, run: () => openAssistant("scaletta") },
  { id: "assistant.improve", label: "Migliora il mio testo", group: "Azioni", icon: "edit", keywords: "assistente riscrivi correggi stile", enabled: () => review.canSample, run: () => openAssistant("migliora") },
  { id: "assistant.draft", label: "Scrivi una bozza con segnaposto", group: "Azioni", icon: "file-text", keywords: "assistente bozza traccia dato mancante fonte", enabled: () => review.canSample, run: () => openAssistant("bozza") },
  { id: "ailog.copy", label: "Copia il registro d'uso dell'IA", group: "Azioni", icon: "copy", keywords: "trasparenza ateneo relatore ia intelligenza artificiale", run: async () => { try { await navigator.clipboard.writeText(await aiLogText()); toast("Registro d'uso dell'IA copiato (Markdown)", "ok"); } catch { toast("Copia non riuscita", "warn"); } } },
  { id: "meeting.new", label: "Nuovo incontro con il relatore", group: "Azioni", icon: "supervisor", keywords: "relatore appunti decisioni briefing ricevimento", enabled: () => !!app.data.project?.setupDone, run: () => openMeetingDialog(null) },
  { id: "glossary.add", label: "Aggiungi un simbolo al glossario", group: "Azioni", icon: "table", keywords: "glossario sigla unità grandezza", enabled: () => !!app.data.project?.setupDone, run: () => openEntryDialog(null) },
  { id: "formula.add", label: "Controlla una formula", group: "Azioni", icon: "compare", keywords: "dimensioni unità equazione dimensionale", enabled: () => !!app.data.project?.setupDone, run: () => openFormulaDialog(null) },
  { id: "start", label: "Sto iniziando la tesi: indice, fonti e piano", group: "Azioni", icon: "flag", keywords: "avvio inizio indice proposta piano", enabled: () => !!app.data.project?.setupDone, run: () => go("avvio") },
  { id: "theme", label: "Cambia tema chiaro/scuro", group: "Aspetto", icon: "moon", keys: ["Mod", "J"], keywords: "scuro chiaro dark light", run: toggleTheme },
);
installShortcuts();

/** Capitoli e attività cercabili dalla palette. */
function registerDynamic() {
  unregisterGroup("Capitoli");
  unregisterGroup("Attività");
  unregisterGroup("Fonti");
  const live = app.data.chapters.filter((c) => !c.data.missing);
  register(
    ...live.map((c, i) => ({ id: `ch.${c.id}`, label: `${i + 1} · ${c.data.title}`, group: "Capitoli" as const, icon: "thesis", run: () => { selectChapter(c.id); go("tesi"); } })),
    ...app.data.sources.slice(0, 80).map((s) => ({ id: `src.${s.id}`, label: s.data.title, group: "Fonti" as const, icon: "sources", run: () => { selectSource(s.id, ""); go("fonti"); } })),
    ...app.data.tasks.filter((t) => t.data.status !== "done").slice(0, 60).map((t) => ({ id: `task.${t.id}`, label: t.data.title, group: "Attività" as const, icon: "plan", run: () => openTask(t) })),
  );
}

window.addEventListener("hashchange", () => {
  const r = location.hash.slice(1) as Route;
  if (r !== route && (["home", "tesi", "fonti", "revisione", "relatore", "dati", "discussione", "piano", "avvio", "impostazioni"] as Route[]).includes(r)) go(r);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") shell.root.classList.remove("nav-open"); });

/* ---------- avvio ---------- */
const initial = location.hash.slice(1) as Route;
route = (["home", "tesi", "fonti", "revisione", "relatore", "dati", "discussione", "piano", "avvio", "impostazioni"] as Route[]).includes(initial) ? initial : "home";

if (!(window as { claude?: unknown }).claude && location.protocol === "file:" ) {
  // anteprima locale dell'interfaccia (sviluppo): dati di esempio, mai salvati
  shell.setHeader("Home", "Anteprima");
  const body = h("div", { class: "page" });
  shell.content.append(h("div", { class: "demo-banner" }, icon("info"), h("span", { text: "Anteprima con dati di esempio: nessun dato reale è letto o salvato." })), body);
  renderToday(body, demoToday(new Date()), { onSuggest: () => new Promise((r) => setTimeout(() => r(demoSuggestion()), 1200)), onToggleTask: () => undefined, onOpenChapter: () => undefined, onAddTask: () => undefined });
} else {
  render(true);
  void app.init().then(async () => {
    initReview();
    initSupervisor();
    initGlossary();
    initDefense();
    const viewer = await cap("user");
    if (app.data.persistent && !(await viewer?.isOwner().catch(() => false))) {
      sharedView = await readShared();
      if (sharedView) shell.root.classList.add("shared-mode");
    }
    setAssistantContext(() => {
      const label = ROUTES.find((x) => x.id === route)?.label ?? (route === "avvio" ? "Sto iniziando la tesi" : "Impostazioni");
      const chId = route === "tesi" ? selectedChapter() : null;
      const ch = chId ? app.data.chapters.find((c) => c.id === chId) : null;
      return { screen: ch ? `${label} › ${ch.data.title}` : label, chapterId: ch ? ch.id : null };
    });
    app.on(() => { registerDynamic(); render(); });
    canSuggest = !!(await cap("sample"));
    setGlossarySample(canSuggest);
    setDefenseSample(canSuggest);
    render(true);
    void setDockIcon();
    // sincronizzazione leggera all'apertura: controlla solo la data di modifica
    const waitLoaded = () => new Promise<void>((res) => { if (!app.data.loading) return res(); const off = app.on(() => { if (!app.data.loading) { off(); res(); } }); });
    await waitLoaded();
    const src = app.data.project?.source;
    if (app.data.project?.setupDone && src && src.kind !== "manual") runSync(false).catch(() => undefined);
  });
}

/** Icona dell'app desktop: l'icona del marchio disegnata su una tela di 256 px. */
async function setDockIcon() {
  const d = await cap("desktop");
  if (!d?.app?.dock) return;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(appIconSvg);
  await img.decode().catch(() => undefined);
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  cv.getContext("2d")?.drawImage(img, 0, 0, 256, 256);
  d.app.dock.setIcon(cv.toDataURL("image/png")).catch(() => undefined);
}

