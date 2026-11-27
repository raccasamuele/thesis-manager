/**
 * Pannello dell'assistente (Ctrl/⌘+I), apribile da ogni schermata: domande con strumenti,
 * scaletta, «migliora il mio testo» con le differenze, bozza con segnaposto. E il riquadro
 * «Affermazioni e fonti» del capitolo. Le proposte si copiano: l'app non scrive nella tesi.
 */
import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { panel, button, chip } from "../ui/widgets";
import { select, textarea } from "../ui/form";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import { review } from "../app/review";
import { write, askAssistant, mapClaims, readClaims, aiLogText, type Turn } from "../app/assistant";
import { saveToComputer } from "../app/sources";
import { MODE_LABEL, splitPlaceholders, placeholders, wordDiff, claimCounts, SUPPORT_LABEL, type WritingMode, type WritingResult, type ClaimsDoc, type ClaimSupport } from "../core/writing";
import { shortCite, QUOTE_CHECK_LABEL } from "../core/sources";
import { chapterLabel } from "./plan";

type Tab = "chiedi" | WritingMode;
const TABS: Array<[Tab, string, string]> = [["chiedi", "Chiedi", "chat"], ["scaletta", "Scaletta", "list"], ["migliora", "Migliora", "edit"], ["bozza", "Bozza", "file-text"]];

let drawer: HTMLElement | null = null;
let tab: Tab = "chiedi";
let turns: Turn[] = [];
const drafts: Record<string, string> = {};
const results: Partial<Record<WritingMode, { r: WritingResult; input: string; chapterId: string | null }>> = {};
let busy: AbortController | null = null;
let getContext: () => { screen: string; chapterId: string | null } = () => ({ screen: "Home", chapterId: null });

export function setAssistantContext(fn: typeof getContext): void { getContext = fn; }
export const isAssistantOpen = () => !!drawer;

async function copy(text: string, what = "Testo") {
  try { await navigator.clipboard.writeText(text); toast(`${what} copiato`, "ok", 1500); } catch { toast("Copia non riuscita: seleziona il testo a mano.", "warn"); }
}

function withPlaceholders(text: string): HTMLElement {
  return h("div", { class: "as-text" }, splitPlaceholders(text).map((p) => (p.ph ? h("mark", { class: "as-ph", text: p.t }) : p.t)));
}

function resultBlock(mode: WritingMode, res: { r: WritingResult; input: string }): HTMLElement {
  const ph = placeholders(res.r.text);
  let showDiff = mode === "migliora";
  const body = h("div");
  const paint = () => {
    clear(body);
    if (showDiff) body.append(h("div", { class: "as-text as-diff", "aria-label": "Differenze rispetto al tuo testo" }, wordDiff(res.input, res.r.text).map((d) => (d.op === "=" ? d.t : h(d.op === "+" ? "ins" : "del", { text: d.t })))));
    else body.append(withPlaceholders(res.r.text));
  };
  paint();
  const toggle = mode === "migliora" ? h("div", { class: "segmented", role: "group", "aria-label": "Vista" },
    ([[true, "Differenze"], [false, "Testo proposto"]] as const).map(([v, l]) => {
      const b = h("button", { type: "button", "aria-pressed": String(showDiff === v), onclick: () => { showDiff = v; toggle?.querySelectorAll("button").forEach((x, i) => x.setAttribute("aria-pressed", String((i === 0) === v))); paint(); } }, l);
      return b;
    })) : null;
  return h("div", { class: "suggestion as-result" },
    h("div", { class: "as-result-head" },
      h("span", { class: "origin origin-suggestion" }, icon("edit"), `Proposta di Claude · ${MODE_LABEL[mode]}`),
      button({ label: "Copia", icon: "copy", size: "sm", kind: "ghost", onClick: () => void copy(res.r.text, "Testo") })),
    toggle,
    body,
    ph.data || ph.source ? h("p", { class: "as-ph-count" }, icon("alert-triangle"), `Da completare a mano: ${[ph.data ? (ph.data === 1 ? "1 dato mancante" : `${ph.data} dati mancanti`) : "", ph.source ? (ph.source === 1 ? "1 fonte da trovare" : `${ph.source} fonti da trovare`) : ""].filter(Boolean).join(", ")}.`) : null,
    res.r.notes.length ? h("ul", { class: "as-notes" }, res.r.notes.map((n) => h("li", { text: n }))) : null,
  );
}

function chapterSelect(value: string | null, onChange: (v: string | null) => void): HTMLSelectElement {
  const live = app.data.chapters.filter((c) => !c.data.missing);
  const s = select(value ?? "", [["", "Nessun capitolo (tesi intera)"], ...live.map((c) => [c.id, chapterLabel(c.id) ?? c.data.title] as [string, string])], (v) => onChange(v || null));
  s.setAttribute("aria-label", "Capitolo");
  return s;
}

function renderBody(host: HTMLElement) {
  clear(host);
  const ctx = getContext();
  if (!review.canSample) {
    host.append(h("div", { class: "notice", dataset: { kind: "warn" } }, icon("plug-off"), h("span", { text: "Claude non è disponibile in questa vista: l'assistente funziona aprendo l'app da claude.ai o dall'app desktop." })));
    return;
  }
  if (tab === "chiedi") {
    const log = h("div", { class: "as-log", "aria-live": "polite" },
      turns.length ? turns.map((t) => t.role === "user"
        ? h("p", { class: "as-q", text: t.content })
        : h("div", { class: "interp as-a" }, h("span", { class: "origin origin-interp" }, icon("chat"), "Risposta di Claude"), h("div", { class: "as-text", text: t.content }), h("div", { class: "btn-row" }, button({ label: "Copia", icon: "copy", size: "sm", kind: "ghost", onClick: () => void copy(t.content, "Risposta") }))))
        : h("div", { class: "as-hints" },
          h("p", { class: "hint", text: "Chiedi qualcosa sulla tua tesi. Claude legge capitoli, segnalazioni, attività e fonti con gli strumenti, e sa che schermata hai aperto." }),
          ["Cosa manca al capitolo che sto guardando?", "Quali segnalazioni gravi dovrei sistemare per prime?", "Quali fonti uso per giustificare le ipotesi del modello?"].map((q) => h("button", { type: "button", class: "as-sample", onclick: () => { ta.value = q; ta.focus(); } }, icon("chevron-right"), q))));
    const status = h("p", { class: "hint as-status", role: "status" });
    const ta = textarea(drafts.chiedi ?? "", { rows: 3, placeholder: "Scrivi la domanda (Ctrl+Invio per inviare)" });
    ta.addEventListener("input", () => (drafts.chiedi = ta.value));
    const send = async () => {
      const q = ta.value.trim();
      if (!q || busy) return;
      turns.push({ role: "user", content: q });
      drafts.chiedi = "";
      busy = new AbortController();
      renderBody(host);
      const live = h("div", { class: "interp as-a" }, h("span", { class: "origin origin-interp" }, icon("chat"), "Claude sta rispondendo…"), h("div", { class: "as-text" }));
      host.querySelector(".as-log")!.append(live);
      try {
        const text = await askAssistant(turns, `${ctx.screen}${ctx.chapterId ? ` (capitolo id ${ctx.chapterId})` : ""}`, {
          signal: busy.signal,
          onText: (t) => { (live.lastChild as HTMLElement).textContent = t; },
          onTool: (m) => { const s = host.querySelector(".as-status"); if (s) s.textContent = m; },
        });
        turns.push({ role: "assistant", content: text });
      } catch (e) {
        turns.pop();
        drafts.chiedi = q;
        if (!busy?.signal.aborted) toast((e as Error).message, "crit", 6000);
      } finally { busy = null; if (drawer) renderBody(host); }
    };
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); } });
    const go = button({ label: busy ? "Interrompi" : "Invia", icon: busy ? "close" : "chevron-right", kind: busy ? "default" : "primary", size: "sm", onClick: () => (busy ? busy.abort() : void send()) });
    host.append(log, h("div", { class: "as-compose" }, ta, h("div", { class: "btn-row" }, status, h("span", { class: "spacer" }), turns.length ? button({ label: "Nuova conversazione", size: "sm", kind: "ghost", onClick: () => { turns = []; renderBody(host); } }) : null, go)));
    requestAnimationFrame(() => ta.focus());
    return;
  }

  const mode = tab;
  let chapterId = results[mode]?.chapterId ?? ctx.chapterId;
  const help: Record<WritingMode, string> = {
    scaletta: "Claude propone titoli di sezione e cosa scrivere in ognuna, a partire da obiettivi, struttura attuale e fonti collegate.",
    migliora: "Incolla un paragrafo o una sezione: Claude ne migliora forma e chiarezza senza aggiungere contenuti. Vedi le differenze parola per parola.",
    bozza: "Una traccia da riscrivere con parole tue. Dove manca un dato o una fonte trovi [DATO MANCANTE] o [FONTE?]: niente viene inventato.",
  };
  const ta = textarea(drafts[mode] ?? "", { rows: mode === "migliora" ? 8 : 3, placeholder: mode === "migliora" ? "Incolla qui il tuo testo" : mode === "bozza" ? "Quale parte? Per esempio: 2.3 Ipotesi del modello, con i punti da toccare" : "Indicazioni facoltative: taglio, lunghezza, cosa includere" });
  ta.addEventListener("input", () => (drafts[mode] = ta.value));
  const out = h("div", { class: "as-out" });
  if (results[mode]) out.append(resultBlock(mode, results[mode]!));
  const run = async () => {
    const input = ta.value.trim();
    if (mode === "migliora" && !input) { toast("Incolla prima il testo da migliorare.", "warn"); return; }
    if (busy) return;
    busy = new AbortController();
    clear(out);
    out.append(h("div", { class: "notice", dataset: { kind: "info" }, role: "status" }, h("span", { class: "spinner" }), h("span", { text: "Claude sta scrivendo la proposta…" })));
    btn.disabled = true;
    try {
      const r = await write(mode, input, chapterId, busy.signal);
      results[mode] = { r, input, chapterId };
    } catch (e) { if (!busy?.signal.aborted) toast((e as Error).message, "crit", 6000); }
    finally { busy = null; if (drawer) renderBody(host); }
  };
  const btn = button({ label: results[mode] ? "Rigenera" : "Proponi", icon: "edit", kind: "primary", size: "sm", onClick: () => void run() });
  btn.disabled = !!busy;
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run(); } });
  host.append(
    h("p", { class: "hint", text: help[mode] }),
    chapterSelect(chapterId, (v) => (chapterId = v)),
    ta,
    h("div", { class: "btn-row" }, h("span", { class: "spacer" }), btn),
    out,
  );
}

export function toggleAssistant(): void {
  if (drawer) { closeAssistant(); return; }
  const previous = document.activeElement as HTMLElement | null;
  const body = h("div", { class: "as-body" });
  const tabs = h("div", { class: "segmented as-tabs", role: "tablist", "aria-label": "Modalità dell'assistente" });
  const ctxLine = h("span", { class: "as-ctx" });
  const paintTabs = () => {
    clear(tabs);
    for (const [id, label, ic] of TABS) tabs.append(h("button", { type: "button", role: "tab", "aria-selected": String(tab === id), "aria-pressed": String(tab === id), onclick: () => { tab = id; paintTabs(); renderBody(body); } }, icon(ic), label));
    const c = getContext();
    ctxLine.textContent = `Contesto: ${c.screen}`;
  };
  paintTabs();
  const exportLog = async () => {
    const text = await aiLogText();
    const r = await saveToComputer(`registro-uso-ia-${new Date().toISOString().slice(0, 10)}.md`, text, "text/markdown").catch(() => null);
    if (r === "saved" || r === "txt") toast("Registro d'uso dell'IA salvato", "ok");
    else if (r !== "declined") void copy(text, "Registro");
  };
  drawer = h("aside", { class: "as-drawer", role: "complementary", "aria-label": "Assistente" },
    h("header", { class: "as-head" },
      h("span", { class: "as-title" }, icon("chat"), "Assistente"),
      ctxLine,
      h("span", { class: "spacer" }),
      button({ label: "Chiudi l'assistente", icon: "close", kind: "ghost", size: "sm", iconOnly: true, onClick: closeAssistant })),
    tabs,
    body,
    h("footer", { class: "as-foot" }, icon("lock"), h("span", { text: "Le proposte non toccano la tesi e finiscono nel registro d'uso dell'IA." }), h("button", { type: "button", class: "link-btn", onclick: () => void exportLog() }, "Esporta il registro")),
  );
  onEsc = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || document.querySelector(".scrim")) return;
    e.preventDefault();
    closeAssistant();
    if (previous?.isConnected) previous.focus();
  };
  document.addEventListener("keydown", onEsc);
  document.body.append(drawer);
  document.body.classList.add("has-assistant");
  renderBody(body);
}

let onEsc: ((e: KeyboardEvent) => void) | null = null;

export function closeAssistant(): void {
  if (onEsc) document.removeEventListener("keydown", onEsc);
  onEsc = null;
  busy?.abort();
  drawer?.remove();
  drawer = null;
  document.body.classList.remove("has-assistant");
}

/** Apre l'assistente su una modalità (dalla palette). */
export function openAssistant(t: Tab): void {
  tab = t;
  if (drawer) closeAssistant();
  toggleAssistant();
}

/* ---------------- riquadro «Affermazioni e fonti» ---------------- */

const claimsCache = new Map<string, ClaimsDoc | null>();
const SUPPORT_GLYPH: Record<ClaimSupport, string> = { fonte: "check-circle", verificare: "circle-half", manca: "circle-dashed" };

export function claimsPanel(chapterId: string): HTMLElement {
  const body = h("div", { class: "cl-body" });
  const ch = app.data.chapters.find((c) => c.id === chapterId);
  let running = false;
  const paint = (doc: ClaimsDoc | null | undefined, msg?: string) => {
    clear(body);
    if (msg) { body.append(h("div", { class: "notice", dataset: { kind: "info" }, role: "status" }, h("span", { class: "spinner" }), h("span", { class: "cl-msg", text: msg }))); return; }
    if (doc === undefined) { body.append(h("p", { class: "empty-text", text: "Carico…" })); return; }
    if (!doc || !doc.claims.length) {
      body.append(h("p", { class: "empty-text", text: doc ? "Claude non ha trovato affermazioni che richiedono una fonte." : "Claude individua le affermazioni che richiedono una fonte e le collega alle fonti della biblioteca. Ogni passaggio citato da una fonte viene cercato dal codice nel PDF." }));
      return;
    }
    const n = claimCounts(doc.claims);
    const stale = ch?.data.textHash && doc.textHash !== ch.data.textHash;
    body.append(
      h("div", { class: "cl-sum" }, (["manca", "verificare", "fonte"] as ClaimSupport[]).map((s) => h("span", { class: `cl-s cl-${s}` }, icon(SUPPORT_GLYPH[s]), `${n[s]} · ${SUPPORT_LABEL[s].toLowerCase()}`)),
        stale ? h("span", { class: "rv-stale" }, icon("edit"), "Testo cambiato dopo la mappa") : null),
      h("ol", { class: "cl-list" }, doc.claims.map((c) => {
        const src = c.sourceId ? app.data.sources.find((s) => s.id === c.sourceId) : null;
        return h("li", { class: `cl-item cl-${c.support}` },
          h("div", { class: "cl-row" }, h("span", { class: `cl-s cl-${c.support}`, title: SUPPORT_LABEL[c.support] }, icon(SUPPORT_GLYPH[c.support]), SUPPORT_LABEL[c.support]), c.section ? h("span", { class: "rv-where", text: c.section }) : null),
          h("blockquote", { class: c.verified ? "" : "unverified", text: c.text, title: c.verified ? "Dal testo della tesi" : "Non ritrovata alla lettera nel testo" }),
          src ? h("div", { class: "cl-src" }, chip(`${shortCite(src.data)}${c.page ? `, p. ${c.page}` : ""}`, "sources"),
            c.evidenceCheck ? h("span", { class: `q-check q-check-${c.evidenceCheck}` }, icon(c.evidenceCheck === "no" ? "x-circle" : "check-circle"), QUOTE_CHECK_LABEL[c.evidenceCheck]) : null) : null,
          c.evidence ? h("p", { class: "cl-ev", text: `«${c.evidence}»` }) : null,
          c.note ? h("p", { class: "cl-note" }, h("span", { class: "origin origin-interp" }, icon("chat"), "Claude"), " ", c.note) : null,
        );
      })),
      h("p", { class: "hint", text: `Mappa del ${new Date(doc.at).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. Le citazioni le inserisci tu nel documento.` }),
    );
  };
  const run = async () => {
    if (running) return;
    running = true;
    btn.disabled = true;
    paint(null, "Claude legge il capitolo e cerca nelle fonti…");
    try {
      const doc = await mapClaims(chapterId, (m) => { const el = body.querySelector(".cl-msg"); if (el) el.textContent = m; });
      claimsCache.set(chapterId, doc);
      paint(doc);
    } catch (e) { toast((e as Error).message, "crit", 6000); paint(claimsCache.get(chapterId) ?? null); }
    finally { running = false; btn.disabled = !review.canSample; }
  };
  const btn = button({ label: "Mappa", icon: "link", size: "sm", onClick: () => void run() });
  btn.disabled = !review.canSample;
  if (claimsCache.has(chapterId)) paint(claimsCache.get(chapterId));
  else { paint(undefined); void readClaims(chapterId).then((d) => { claimsCache.set(chapterId, d); paint(d); }); }
  return panel({ title: "Affermazioni e fonti", icon: "link", actions: [btn], body, cls: "cl-panel" });
}
