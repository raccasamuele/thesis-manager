/**
 * Dati tecnici (F5): glossario di simboli e sigle, formule con controllo dimensionale, unità
 * scritte nel testo. Riquadro «Dati tecnici» nel capitolo.
 */
import { h, clear, append } from "../ui/dom";
import { icon } from "../icons";
import { panel, empty, button } from "../ui/widgets";
import { field, select, input } from "../ui/form";
import { openDialog, confirmDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import { gl, newEntry, newFormula, saveEntry, saveFormula, deleteEntry, deleteFormula, loadTexts, proposeGlossary, addProposed } from "../app/glossary";
import { saveToComputer } from "../app/sources";
import { glossaryIssues, glossaryMarkdown, symbolsIn, unitMap, dimOf, type GlossaryEntry, type Formula, type UnitIssue } from "../core/glossary";
import { checkFormula, type FormulaCheck } from "../core/units";
import { chapterLabel } from "./plan";
import type { Doc } from "../data/store";

const nn = (xs: Array<Node | null | undefined | false>) => xs.filter(Boolean) as Node[];
let q = "";
let canSample = false;
export const setGlossarySample = (v: boolean) => { canSample = v; };

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copiato`, "ok", 1500); } catch { toast("Copia non riuscita.", "warn"); }
}
function busy(btn: HTMLButtonElement, label: string, fn: () => Promise<unknown>) {
  const prev = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = label;
  return fn().catch((e) => toast((e as Error).message, "crit")).finally(() => { btn.disabled = false; btn.innerHTML = prev; });
}
const chapterOpts = (): Array<[string, string]> => [["", "Nessun capitolo"], ...app.data.chapters.filter((c) => !c.data.missing).map((c) => [c.id, chapterLabel(c.id) ?? c.data.title] as [string, string])];

function checkLine(c: FormulaCheck): HTMLElement {
  return c.ok
    ? h("span", { class: "gl-ok" }, icon("check-circle"), `Dimensioni coerenti · ${c.lhs}`)
    : h("span", { class: "gl-bad" }, icon("alert-triangle"), c.issues[0] ?? "Non verificabile");
}

/* ---------------- dialoghi ---------------- */

export function openEntryDialog(id: string | null, preset: Partial<GlossaryEntry> = {}): void {
  const cur = id ? gl.entries.find((e) => e.id === id)?.data : null;
  const e: GlossaryEntry = cur ? { ...cur } : newEntry(preset);
  const sym = input(e.symbol, { placeholder: "Es. P_el" });
  const meaning = input(e.meaning, { placeholder: "Es. potenza elettrica" });
  const unit = input(e.unit, { placeholder: "Es. kW (vuoto se adimensionale)" });
  const kind = select<GlossaryEntry["kind"]>(e.kind, [["simbolo", "Simbolo di una grandezza"], ["sigla", "Sigla"]]);
  const ch = select(e.chapterIds[0] ?? "", chapterOpts());
  const dimHint = h("p", { class: "hint" });
  const upd = () => { const d = unit.value.trim() ? dimOf(unit.value) : "adimensionale"; dimHint.textContent = d ? `Dimensione: ${d}` : "Unità non riconosciuta: usa le unità SI (kW, kWh, W/m², m/s, €/kWh)."; dimHint.classList.toggle("gl-bad", !d); };
  unit.addEventListener("input", upd);
  upd();
  const save = button({ label: "Salva", kind: "primary", onClick: () => void busy(save, "Salvo…", async () => {
    if (!sym.value.trim()) { toast("Scrivi il simbolo.", "warn"); return; }
    await saveEntry(id, { ...e, symbol: sym.value.trim(), meaning: meaning.value.trim(), unit: kind.value === "sigla" ? "" : unit.value.trim(), kind: kind.value as GlossaryEntry["kind"], chapterIds: ch.value ? [ch.value, ...e.chapterIds.filter((x) => x !== ch.value)] : e.chapterIds });
    d.close();
  }) });
  const del = id ? button({ label: "Elimina", icon: "trash", kind: "ghost", onClick: async () => { if (await confirmDialog({ title: "Eliminare la voce?", text: `«${e.symbol}» esce dal glossario.`, ok: "Elimina", danger: true })) { d.close(); await deleteEntry(id); } } }) : null;
  const d = openDialog({
    title: id ? "Voce del glossario" : "Nuova voce del glossario",
    body: [h("div", { class: "gl-grid" }, field("Simbolo o sigla", sym), field("Tipo", kind)), field("Significato", meaning), field("Unità", unit), dimHint, field("Capitolo dove compare per la prima volta", ch)],
    foot: nn([del, h("span", { class: "spacer" }), button({ label: "Annulla", kind: "ghost", onClick: () => d.close() }), save]),
  });
}

export function openFormulaDialog(id: string | null, chapterId: string | null = null): void {
  const cur = id ? gl.formulas.find((f) => f.id === id)?.data : null;
  const f: Formula = cur ? { ...cur } : newFormula({ chapterId });
  const name = input(f.name, { placeholder: "Es. energia prodotta" });
  const expr = input(f.expr, { placeholder: "Es. E = P · t" });
  expr.classList.add("gl-mono");
  const ch = select(f.chapterId ?? "", chapterOpts());
  const out = h("div", { class: "gl-check", "aria-live": "polite" });
  const run = () => {
    clear(out);
    if (!expr.value.trim()) return;
    const c = checkFormula(expr.value, unitMap(gl.entries.map((x) => x.data)));
    append(out, [h("span", { class: "origin origin-data" }, icon("database"), "Controllo del codice"), checkLine(c), c.issues.length > 1 ? h("ul", null, c.issues.slice(1).map((i) => h("li", { text: i }))) : null,
      c.lhs || c.rhs ? h("p", { class: "hint", text: `Sinistra: ${c.lhs ?? "?"} · Destra: ${c.rhs ?? "?"}` }) : null,
      ...c.issues.filter((i) => i.includes("non è nel glossario")).map((i) => { const s = /«(.+?)»/.exec(i)?.[1] ?? ""; return button({ label: `Aggiungi «${s}» al glossario`, icon: "plus", size: "sm", kind: "ghost", onClick: () => openEntryDialog(null, { symbol: s, chapterIds: ch.value ? [ch.value] : [] }) }); })]);
  };
  expr.addEventListener("input", run);
  run();
  const save = button({ label: "Salva", kind: "primary", onClick: () => void busy(save, "Salvo…", async () => {
    if (!expr.value.trim()) { toast("Scrivi la formula.", "warn"); return; }
    await saveFormula(id, { ...f, name: name.value.trim(), expr: expr.value.trim(), chapterId: ch.value || null });
    d.close();
  }) });
  const del = id ? button({ label: "Elimina", icon: "trash", kind: "ghost", onClick: async () => { d.close(); await deleteFormula(id); } }) : null;
  const d = openDialog({
    title: id ? "Formula" : "Nuova formula",
    body: [field("Formula", expr, { hint: "Usa i simboli del glossario: * o · per moltiplicare, / per dividere, ^ per le potenze; funzioni exp, ln, sqrt, sin, cos." }), out, h("div", { class: "gl-grid" }, field("Nome", name), field("Capitolo", ch))],
    foot: nn([del, h("span", { class: "spacer" }), button({ label: "Annulla", kind: "ghost", onClick: () => d.close() }), save]),
  });
}

async function openProposal(btn: HTMLButtonElement) {
  await busy(btn, "Claude legge i capitoli…", async () => {
    const list = await proposeGlossary();
    if (!list.length) { toast("Claude non ha trovato simboli o sigle nuovi.", "info"); return; }
    const chosen = new Set(list.filter((p) => p.inText).map((p) => p.symbol));
    const rows = list.map((p) => {
      const cb = h("input", { type: "checkbox", class: "check", checked: chosen.has(p.symbol) });
      cb.addEventListener("change", () => { if (cb.checked) chosen.add(p.symbol); else chosen.delete(p.symbol); });
      return h("label", { class: "check-line gl-prop" }, cb, h("b", { class: "gl-sym", text: p.symbol }), h("span", { class: "grow", text: p.meaning }), h("span", { class: "gl-mono", text: p.unit || (p.kind === "sigla" ? "sigla" : "–") }),
        p.inText ? null : h("span", { class: "gl-bad", text: "non trovato nel testo" }));
    });
    const ok = button({ label: "Aggiungi le voci scelte", kind: "primary", onClick: () => void busy(ok, "Aggiungo…", async () => { const n = await addProposed(list.filter((p) => chosen.has(p.symbol))); d.close(); toast(n === 1 ? "1 voce aggiunta al glossario" : `${n} voci aggiunte al glossario`, "ok"); }) });
    const d = openDialog({
      title: "Voci proposte da Claude",
      wide: true,
      body: [h("div", { class: "suggestion gl-props" }, h("span", { class: "origin origin-suggestion" }, icon("chat"), "Proposta di Claude · controlla significati e unità"), rows)],
      foot: [button({ label: "Annulla", kind: "ghost", onClick: () => d.close() }), ok],
    });
  });
}

/* ---------------- sezione ---------------- */

const ISSUE_LABEL: Record<UnitIssue["kind"], string> = { scrittura: "Unità scritta male", spazio: "Manca lo spazio", incoerenza: "Scritture diverse" };

function entryRow(d: Doc<GlossaryEntry>): HTMLElement {
  const e = d.data;
  const dim = e.kind === "simbolo" ? dimOf(e.unit) : null;
  return h("tr", { tabindex: "0", onclick: () => openEntryDialog(d.id), onkeydown: (ev: KeyboardEvent) => { if (ev.key === "Enter") openEntryDialog(d.id); } },
    h("td", { class: "gl-sym", text: e.symbol }),
    h("td", null, e.meaning, e.origin === "claude" ? h("span", { class: "hint", text: " · proposta di Claude" }) : null),
    e.kind === "simbolo" ? h("td", { class: "gl-mono", text: e.unit || "–" }) : null,
    e.kind === "simbolo" ? h("td", { class: dim ? "hint" : "gl-bad", text: dim ?? "non riconosciuta" }) : null,
    h("td", { class: "hint", text: e.chapterIds.map((c) => chapterLabel(c)?.split(" · ")[0]).filter(Boolean).join(", ") }));
}

function table(list: Array<Doc<GlossaryEntry>>, sym: boolean): HTMLElement {
  return h("div", { class: "gl-scroll" }, h("table", { class: "gl-table" },
    h("thead", null, h("tr", null, h("th", { scope: "col", text: sym ? "Simbolo" : "Sigla" }), h("th", { scope: "col", text: sym ? "Grandezza" : "Significato" }), sym ? h("th", { scope: "col", text: "Unità" }) : null, sym ? h("th", { scope: "col", text: "Dimensione" }) : null, h("th", { scope: "col", text: "Cap." }))),
    h("tbody", null, list.map(entryRow))));
}

export function renderGlossary(root: HTMLElement, opts: { onGoThesis: () => void }): void {
  clear(root);
  if (gl.unitIssues === null) void loadTexts();
  const all = gl.entries;
  const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const match = (e: GlossaryEntry) => !q || fold(`${e.symbol} ${e.meaning} ${e.unit}`).includes(fold(q));
  const sym = all.filter((e) => e.data.kind === "simbolo" && match(e.data));
  const acr = all.filter((e) => e.data.kind === "sigla" && match(e.data));
  const issues = glossaryIssues(all.map((e) => e.data));
  const units = unitMap(all.map((e) => e.data));
  const search = input(q, { placeholder: "Cerca nel glossario", onChange: (v) => { q = v; app.emit(); } });
  search.setAttribute("aria-label", "Cerca nel glossario");
  search.classList.add("rv-search");
  const propose = button({ label: "Proponi con Claude", icon: "chat", size: "sm", onClick: () => void openProposal(propose) });
  propose.disabled = !canSample || !app.data.chapters.length;
  if (!canSample) propose.title = "Claude non è disponibile in questa vista";
  const md = () => glossaryMarkdown(all.map((e) => e.data));
  append(root, [
    h("div", { class: "toolbar gl-toolbar" }, search, h("span", { class: "spacer" }), propose,
      button({ label: "Copia l'elenco", icon: "copy", size: "sm", kind: "ghost", onClick: () => void copy(md(), "Elenco dei simboli") }),
      button({ label: ".md", icon: "download", size: "sm", kind: "ghost", title: "Scarica l'elenco in Markdown", onClick: () => void saveToComputer("Elenco dei simboli.md", md(), "text/markdown").catch((e) => toast((e as Error).message, "crit")) })),
    issues.length ? h("div", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("ul", { class: "gl-issues" }, issues.map((i) => h("li", { text: i.text })))) : null,
    panel({
      title: "Simboli", icon: "table", count: sym.length, flush: !!sym.length,
      actions: [button({ label: "Aggiungi", icon: "plus", size: "sm", onClick: () => openEntryDialog(null) })],
      body: sym.length ? table(sym, true) : empty({ icon: "table", title: q ? "Nessun simbolo trovato" : "Ancora nessun simbolo", text: "Il glossario raccoglie simboli, grandezze e unità usati nella tesi: serve per l'elenco dei simboli e per controllare le dimensioni delle formule. Puoi farlo proporre a Claude dal testo dei capitoli.", action: q ? undefined : button({ label: "Aggiungi un simbolo", icon: "plus", onClick: () => openEntryDialog(null) }) }),
    }),
    panel({
      title: "Formule", icon: "compare", count: gl.formulas.length || undefined, flush: !!gl.formulas.length,
      actions: [button({ label: "Aggiungi", icon: "plus", size: "sm", onClick: () => openFormulaDialog(null) })],
      body: gl.formulas.length ? h("ul", { class: "gl-formulas" }, gl.formulas.map((f) => {
        const c = checkFormula(f.data.expr, units);
        return h("li", null, h("button", { type: "button", class: "gl-frow", onclick: () => openFormulaDialog(f.id) },
          h("span", { class: "grow" }, h("span", { class: "gl-mono", text: f.data.expr }), h("span", { class: "hint", text: [f.data.name, chapterLabel(f.data.chapterId)].filter(Boolean).join(" · ") })), checkLine(c)));
      })) : h("p", { class: "hint", text: "Scrivi le formule principali con i simboli del glossario: il codice controlla che i due membri abbiano la stessa dimensione e che somme e argomenti delle funzioni siano coerenti." }),
    }),
    panel({ title: "Sigle", icon: "list", count: acr.length || undefined, flush: !!acr.length, body: acr.length ? table(acr, false) : h("p", { class: "hint", text: "Le sigle (CER, PNRR…) con il significato per esteso, per l'elenco delle sigle." }) }),
    unitsPanel(null, opts),
  ]);
}

function unitsPanel(chapterId: string | null, opts: { onGoThesis: () => void }): HTMLElement | null {
  const list = (gl.unitIssues ?? []).filter((i) => !chapterId || i.chapterId === chapterId);
  if (chapterId && !list.length) return null;
  const refresh = button({ label: "Rileggi", icon: "sync", size: "sm", kind: "ghost", onClick: () => void busy(refresh, "Leggo…", () => loadTexts(true)) });
  return panel({
    title: "Unità scritte nel testo", icon: "alert-triangle", count: list.length || undefined, flush: !!list.length,
    actions: chapterId ? [] : [refresh],
    body: gl.unitIssues === null ? h("p", { class: "hint", text: "Leggo il testo dei capitoli…" })
      : !app.data.chapters.length ? empty({ icon: "thesis", title: "Nessun capitolo letto", text: "Sincronizza la tesi per controllare come sono scritte le unità.", action: button({ label: "Vai alla Tesi", icon: "thesis", onClick: opts.onGoThesis }) })
      : list.length ? h("ul", { class: "gl-units" }, list.map((i) => h("li", null,
        h("span", { class: "gl-kind", text: ISSUE_LABEL[i.kind] }),
        h("span", { class: "gl-mono", text: i.text }),
        h("span", { class: "grow hint", text: `${i.suggestion}${i.count > 1 ? ` (${i.count} volte)` : ""}${chapterId ? "" : ` · ${chapterLabel(i.chapterId) ?? ""}`}` }))))
      : h("p", { class: "hint" }, icon("check-circle"), " Nessun problema: le unità sono scritte in modo corretto e coerente."),
  });
}

/** Riquadro «Dati tecnici» nel dettaglio del capitolo. */
export function chapterTechPanel(chapterId: string, opts: { onOpenAll: () => void }): HTMLElement | null {
  if (!gl.texts.has(chapterId)) { void loadTexts(); return null; }
  const text = gl.texts.get(chapterId) ?? "";
  const used = symbolsIn(text, gl.entries.map((e) => e.data));
  const formulas = gl.formulas.filter((f) => f.data.chapterId === chapterId);
  const unitIss = (gl.unitIssues ?? []).filter((i) => i.chapterId === chapterId);
  if (!used.length && !formulas.length && !unitIss.length && !gl.entries.length) return null;
  const units = unitMap(gl.entries.map((e) => e.data));
  return panel({
    title: "Dati tecnici", icon: "table",
    actions: [button({ label: "Formula", icon: "plus", size: "sm", kind: "ghost", onClick: () => openFormulaDialog(null, chapterId) }), button({ label: "Glossario", size: "sm", kind: "ghost", onClick: opts.onOpenAll })],
    body: nn([
      used.length ? h("p", { class: "gl-used" }, h("span", { class: "hint", text: "Simboli usati: " }), used.map((e, i) => [i ? ", " : "", h("b", { class: "gl-sym", text: e.symbol }), e.unit ? h("span", { class: "hint", text: ` [${e.unit}]` }) : null])) : h("p", { class: "hint", text: "Nessun simbolo del glossario compare in questo capitolo." }),
      formulas.length ? h("ul", { class: "gl-formulas" }, formulas.map((f) => h("li", null, h("button", { type: "button", class: "gl-frow", onclick: () => openFormulaDialog(f.id) }, h("span", { class: "grow gl-mono", text: f.data.expr }), checkLine(checkFormula(f.data.expr, units)))))) : null,
      unitIss.length ? h("ul", { class: "gl-units" }, unitIss.map((i) => h("li", null, h("span", { class: "gl-kind", text: ISSUE_LABEL[i.kind] }), h("span", { class: "gl-mono", text: i.text }), h("span", { class: "grow hint", text: i.suggestion })))) : null,
    ]),
  });
}
