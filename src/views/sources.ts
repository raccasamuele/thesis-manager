/**
 * Fonti (F2): biblioteca con filtri, scheda con citazioni verificate, domande alla biblioteca,
 * confronto ed esportazione. Tre stili distinti (PLAN §2.3): dato estratto, interpretazione di
 * Claude, proposta.
 */
import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { panel, empty, button, skeletonRows } from "../ui/widgets";
import { field, input, select, textarea } from "../ui/form";
import { openDialog, confirmDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { app, sourceDefaults } from "../app/state";
import {
  addFromRegistry, addFromFile, driveFileToSource, readPdf, verifyDoi, makeCard, askLibrary, canRead, canTranscribe, transcribePages,
  findDuplicate, saveTextToDrive, saveToComputer, loadPages, type Answer,
} from "../app/sources";
import { searchOpenAlex, crossrefByDoi, registryAvailable } from "../sources/registry";
import { searchFiles } from "../sources/drive";
import { joinPath } from "../sources/adapters";
import { cap } from "../runtime/caps";
import {
  filterSources, shortCite, toBibtex, toRis, compareRows, toCsv, toMarkdownTable, normalizeDoi, COMPARE_FIELDS,
  SOURCE_TYPE_LABEL, READING_LABEL, ORIGIN_LABEL, QUOTE_CHECK_LABEL,
  type Source, type SourceFilter, type ReadingStatus, type SourceType, type RegistryMeta, type SourceCard,
} from "../core/sources";
import type { Doc } from "../data/store";

let selected: string | null = null;
const checked = new Set<string>();
let filter: SourceFilter = { q: "", status: "", chapterId: "", type: "" };
let lastAnswer: { q: string; a: Answer } | null = null;
const busy = new Map<string, string>();

export function selectSource(id: string | null, chapterFilter?: string) {
  selected = id;
  if (chapterFilter !== undefined) filter = { ...filter, chapterId: chapterFilter };
}

const STATUS_GLYPH: Record<ReadingStatus, string> = { toread: "circle-dashed", reading: "circle-half", read: "check-circle", discarded: "x-circle" };
const chapterOptions = (): Array<[string, string]> => app.data.chapters.filter((c) => !c.data.missing).map((c, i) => [c.id, `${i + 1} · ${c.data.title}`]);

function originTag(s: Source): HTMLElement {
  const verified = s.origin === "crossref" || s.origin === "openalex";
  return h("span", { class: `src-origin ${verified ? "is-verified" : "is-unverified"}` }, icon(verified ? "check-circle" : "alert-triangle"), ORIGIN_LABEL[s.origin]);
}

function readingTag(st: ReadingStatus): HTMLElement {
  return h("span", { class: `src-reading rd-${st}` }, icon(STATUS_GLYPH[st]), READING_LABEL[st]);
}

export function renderSources(root: HTMLElement, opts: { repaint: () => void }): void {
  clear(root);
  const all = app.data.sources;
  if (!all.length) {
    root.append(askPanel(), h("section", { class: "panel" }, empty({
      icon: "sources", title: "La biblioteca è vuota",
      text: "Aggiungi le fonti che stai usando: un PDF da Drive o dal computer, un DOI, oppure una ricerca nei registri OpenAlex e Crossref. Dai PDF l'app ricava il testo pagina per pagina, e Claude ne scrive una scheda con citazioni che il codice verifica.",
      action: button({ label: "Aggiungi una fonte", icon: "plus", kind: "primary", onClick: () => openAddDialog() }),
    })));
    return;
  }
  const list = filterSources(all, filter);
  if (!selected || !all.some((s) => s.id === selected)) selected = list[0]?.id ?? all[0].id;

  const listEl = h("ul", { class: "src-list", "aria-label": "Fonti" });
  const detail = h("div", { class: "ch-detail" });
  const selBar = h("div", { class: "src-selbar" });
  const paintSel = () => {
    clear(selBar);
    for (const id of [...checked]) if (!all.some((s) => s.id === id)) checked.delete(id);
    if (!checked.size) { selBar.hidden = true; return; }
    selBar.hidden = false;
    selBar.append(h("span", { class: "num", text: `${checked.size} selezionate` }),
      button({ label: "Confronta", icon: "compare", size: "sm", onClick: () => openCompare(all.filter((s) => checked.has(s.id)).map((s) => s.data)) }),
      button({ label: "Esporta", icon: "download", size: "sm", kind: "ghost", onClick: () => openExport(all.filter((s) => checked.has(s.id)).map((s) => s.data)) }),
      button({ label: "Deseleziona", size: "sm", kind: "ghost", onClick: () => { checked.clear(); paintList(); paintSel(); } }));
  };
  const paintList = () => {
    clear(listEl);
    if (!list.length) listEl.append(h("li", { class: "empty-text pad", text: "Nessuna fonte con questi filtri." }));
    for (const s of list) {
      const cb = h("input", { type: "checkbox", class: "check", checked: checked.has(s.id), "aria-label": `Seleziona ${s.data.title}` });
      cb.addEventListener("change", () => { if (cb.checked) checked.add(s.id); else checked.delete(s.id); paintSel(); });
      listEl.append(h("li", { class: "src-item", "aria-current": s.id === selected ? "true" : undefined },
        cb,
        h("button", { type: "button", class: "src-item-main", onclick: () => { selected = s.id; paintList(); paintDetail(); if (matchMedia("(max-width: 920px)").matches) detail.scrollIntoView({ behavior: "smooth", block: "start" }); } },
          h("span", { class: "src-item-title", text: s.data.title }),
          h("span", { class: "src-item-sub" }, h("span", { text: shortCite(s.data) }), readingTag(s.data.status), s.data.card ? h("span", { class: "src-has-card" }, icon("note"), "scheda") : null),
        ),
      ));
    }
  };
  const paintDetail = () => {
    clear(detail);
    const s = all.find((x) => x.id === selected);
    if (s) detail.append(sourceDetail(s, opts.repaint));
  };
  paintList(); paintDetail(); paintSel();

  const q = input(filter.q ?? "", { type: "search", placeholder: "Cerca per titolo, autore, anno…" });
  let t: ReturnType<typeof setTimeout> | undefined;
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { filter = { ...filter, q: q.value }; opts.repaint(); }, 250); });
  const fStatus = select<string>(filter.status ?? "", [["", "Tutti gli stati"], ...Object.entries(READING_LABEL)] as Array<[string, string]>, (v) => { filter = { ...filter, status: v as ReadingStatus | "" }; opts.repaint(); });
  const fChapter = select<string>(filter.chapterId ?? "", [["", "Tutti i capitoli"], ["none", "Senza capitolo"], ...chapterOptions()], (v) => { filter = { ...filter, chapterId: v }; opts.repaint(); });
  const fType = select<string>(filter.type ?? "", [["", "Tutti i tipi"], ...Object.entries(SOURCE_TYPE_LABEL)] as Array<[string, string]>, (v) => { filter = { ...filter, type: v as SourceType | "" }; opts.repaint(); });

  const counts = { read: all.filter((s) => s.data.status === "read").length, cards: all.filter((s) => s.data.card).length, verified: all.filter((s) => s.data.origin === "crossref" || s.data.origin === "openalex").length };
  root.append(
    h("div", { class: "thesis-stats" },
      stat("Fonti", String(all.length), `${counts.read} lette`),
      stat("Schede", String(counts.cards), "scritte da Claude, citazioni verificate"),
      stat("Metadati verificati", String(counts.verified), "da Crossref o OpenAlex"),
      stat("Senza capitolo", String(all.filter((s) => !s.data.chapterIds.length).length), "da collegare alla tesi"),
    ),
    askPanel(),
    h("div", { class: "thesis-grid src-grid" },
      h("section", { class: "panel" },
        h("header", { class: "panel-head" }, h("h2", { class: "panel-title" }, icon("sources"), "Biblioteca", h("span", { class: "count num", text: list.length === all.length ? String(all.length) : `${list.length} di ${all.length}` }))),
        h("div", { class: "src-filters" }, q, h("div", { class: "toolbar" }, fStatus, fChapter, fType)),
        selBar, listEl,
      ),
      detail,
    ),
  );
}

function stat(label: string, value: string, sub: string): HTMLElement {
  return h("div", { class: "stat" }, h("span", { class: "eyebrow", text: label }), h("strong", { class: "num", text: value }), h("span", { class: "hint", text: sub }));
}

/* ---------------- dettaglio ---------------- */

function sourceDetail(doc: Doc<Source>, repaint: () => void): HTMLElement {
  const s = doc.data;
  const save = (patch: Partial<Source>, msg?: string) => app.saveSource(doc.id, { ...(app.data.sources.find((x) => x.id === doc.id)?.data ?? s), ...patch }).then(() => { if (msg) toast(msg, "ok", 1500); }).catch((e) => toast((e as Error).message, "crit"));
  const run = async (key: string, label: string, fn: (progress: (m: string) => void) => Promise<string | void>) => {
    if (busy.has(doc.id)) return;
    busy.set(doc.id, label);
    repaint();
    try {
      const msg = await fn((m) => { busy.set(doc.id, m); const el = document.querySelector(`[data-busy="${doc.id}"]`); if (el) el.textContent = m; });
      if (msg) toast(msg, "ok", 4000);
    } catch (e) { toast((e as Error).message, "crit", 7000); }
    finally { busy.delete(doc.id); repaint(); }
    void key;
  };
  const working = busy.get(doc.id);

  const links: Node[] = [];
  if (s.url) links.push(h("a", { class: "btn btn-ghost btn-sm", href: s.url, target: "_blank", rel: "noopener noreferrer" }, icon("arrow-up-right"), h("span", { text: s.doi ? "DOI" : "Pagina" })));
  if (s.file?.fileId) links.push(h("a", { class: "btn btn-ghost btn-sm", href: `https://drive.google.com/file/d/${encodeURIComponent(s.file.fileId)}/view`, target: "_blank", rel: "noopener noreferrer" }, icon("arrow-up-right"), h("span", { text: "Apri il file" })));
  if (s.oaUrl && !s.file) links.push(h("a", { class: "btn btn-ghost btn-sm", href: s.oaUrl, target: "_blank", rel: "noopener noreferrer" }, icon("arrow-up-right"), h("span", { text: "PDF open access" })));

  const chapters = chapterOptions();
  const chapterBox = h("div", { class: "src-chapters", role: "group", "aria-label": "Capitoli in cui la usi" },
    chapters.length ? chapters.map(([id, label]) => {
      const on = s.chapterIds.includes(id);
      return h("button", { type: "button", class: "src-ch", "aria-pressed": String(on), onclick: () => save({ chapterIds: on ? s.chapterIds.filter((x) => x !== id) : [...s.chapterIds, id] }).then(repaint) }, icon(on ? "check" : "plus"), label);
    }) : h("span", { class: "hint", text: "I capitoli compaiono dopo la prima sincronizzazione della tesi." }));

  const head = h("section", { class: "panel ch-head" },
    h("div", { class: "src-head-top" },
      h("div", { class: "ch-head-title" },
        h("span", { class: "eyebrow", text: `${SOURCE_TYPE_LABEL[s.type]} · ${shortCite(s)}` }),
        h("h2", { text: s.title }),
        s.authors.length ? h("span", { class: "src-authors", text: s.authors.join(", ") }) : null,
        h("span", { class: "hint", text: [s.venue, s.year, s.citedBy != null ? `citata ${s.citedBy} volte` : null].filter(Boolean).join(" · ") }),
      ),
      h("div", { class: "btn-row" }, ...links),
    ),
    h("div", { class: "src-meta-line" }, originTag(s), s.doi ? h("span", { class: "mono hint", text: s.doi }) : null,
      s.origin !== "crossref" ? button({ label: s.doi ? "Verifica con Crossref" : "Aggiungi il DOI", icon: "check-circle", size: "sm", kind: "ghost", onClick: () => openDoiDialog(doc) }) : null,
      button({ label: "Modifica", icon: "edit", size: "sm", kind: "ghost", onClick: () => openEditDialog(doc) })),
    h("div", { class: "ch-head-fields src-fields" },
      h("label", { class: "field" }, h("span", { text: "Stato di lettura" }), select<ReadingStatus>(s.status, Object.entries(READING_LABEL) as Array<[ReadingStatus, string]>, (v) => save({ status: v }, "Stato aggiornato").then(repaint))),
      h("div", { class: "field" }, h("span", { text: "Capitoli in cui la usi" }), chapterBox),
    ),
  );

  /* testo del documento */
  let textBody: Node[];
  if (working) textBody = [h("p", { class: "src-working" }, h("span", { class: "spinner", "aria-hidden": "true" }), h("span", { dataset: { busy: doc.id }, text: working }))];
  else if (!s.file) textBody = [h("p", { class: "empty-text", text: s.oaUrl ? "Questa fonte ha un PDF open access: scaricalo, mettilo su Drive o nel computer e collegalo qui per leggerne il testo." : "Collega il PDF della fonte per leggerne il testo pagina per pagina e scrivere la scheda." }), h("div", { class: "btn-row" }, button({ label: "Collega il PDF", icon: "link", size: "sm", onClick: () => openAddDialog(doc) }))];
  else if (!canRead(s)) textBody = [h("p", { class: "empty-text", text: `«${s.file.fileName}» non è un PDF: per ora l'app legge il testo solo dai PDF.` })];
  else if (!s.pageChunks) textBody = [h("p", { class: "empty-text", text: `«${s.file.fileName}» è collegato. L'app ne ricava il testo pagina per pagina (resta nel tuo database, il file non viene modificato).` }), h("div", { class: "btn-row" }, button({ label: "Leggi il PDF", icon: "file-text", kind: "primary", size: "sm", onClick: () => run("read", "Leggo il PDF…", async (p) => { const r = await readPdf(doc.id, p); selected = r.id; return r.note; }) }))];
  else {
    const scanned = s.emptyPages.filter((p) => !s.transcribed.includes(p));
    textBody = [
      h("dl", { class: "kv" },
        h("dt", { text: "File" }), h("dd", { text: s.file.fileName }),
        h("dt", { text: "Pagine" }), h("dd", { class: "num", text: String(s.pageCount ?? 0) }),
        s.emptyPages.length ? h("dt", { text: "Senza testo" }) : null, s.emptyPages.length ? h("dd", { text: `${s.emptyPages.length} (probabilmente scansioni)${s.transcribed.length ? `, ${s.transcribed.length} trascritte da Claude` : ""}` }) : null,
      ),
      h("div", { class: "btn-row" },
        button({ label: "Rileggi il PDF", icon: "sync", size: "sm", kind: "ghost", onClick: () => run("read", "Leggo il PDF…", async (p) => { const r = await readPdf(doc.id, p); selected = r.id; return r.note; }) }),
        button({ label: "Mostra il testo", icon: "file-text", size: "sm", kind: "ghost", onClick: () => openPagesDialog(doc) }),
        scanned.length ? transcribeButton(doc, () => run("tr", "Preparo le pagine…", (p) => transcribePages(doc.id, p))) : null,
      ),
    ];
  }
  const textPanel = panel({ title: "Testo del documento", icon: "file-text", body: h("div", { class: "pad stack-sm" }, ...textBody) });

  /* scheda */
  const cardPanel = panel({
    title: "Scheda", icon: "note",
    actions: s.pageChunks && !working ? [button({ label: s.card ? "Riscrivi" : "Scrivi la scheda con Claude", icon: s.card ? "sync" : "chat", size: "sm", kind: s.card ? "ghost" : "primary", onClick: () => run("card", "Claude legge la fonte e scrive la scheda…", () => makeCard(doc.id)) })] : undefined,
    body: s.card ? cardView(s.card, s) : h("p", { class: "empty-text pad", text: s.pageChunks ? "Claude legge il testo e compila domanda, metodo, dati, risultati, limiti e utilità per la tesi, con 3–6 citazioni letterali. Il codice cerca ogni citazione nel PDF e dice se è alla pagina indicata." : "La scheda si scrive dopo aver letto il testo del PDF." }),
  });

  const abstract = s.abstract ? panel({ title: "Abstract", icon: "file-text", body: h("div", { class: "pad" }, h("p", { class: "src-abstract", text: s.abstract }), h("span", { class: "origin origin-data" }, icon("database"), s.origin === "openalex" ? "Dal registro OpenAlex" : s.origin === "crossref" ? "Dal registro Crossref" : "Inserito a mano")) }) : null;

  const notes = textarea(s.notes, { rows: 4, placeholder: "Appunti tuoi su questa fonte", onChange: (v) => save({ notes: v.slice(0, 20000) }, "Note salvate") });
  const notesPanel = panel({ title: "Note", icon: "edit", body: h("div", { class: "pad" }, notes) });
  const foot = h("div", { class: "btn-row src-foot" }, button({ label: "Elimina la fonte", icon: "trash", size: "sm", kind: "ghost", onClick: async () => {
    if (await confirmDialog({ title: "Eliminare la fonte?", text: `«${s.title}» esce dalla biblioteca con scheda, note e testo salvato. Il file su Drive o sul computer resta dov'è.`, ok: "Elimina", danger: true })) {
      await app.deleteSource(doc.id).catch((e) => toast((e as Error).message, "crit"));
      selected = null;
      checked.delete(doc.id);
      repaint();
    }
  } }));
  return h("div", { class: "stack" }, head, cardPanel, textPanel, abstract, notesPanel, foot);
}

function transcribeButton(doc: Doc<Source>, go: () => void): HTMLElement {
  const b = button({ label: "Trascrivi le scansioni con Claude", icon: "chat", size: "sm", kind: "ghost", onClick: go });
  b.hidden = true;
  void canTranscribe().then((ok) => { b.hidden = !ok; });
  void doc;
  return b;
}

function cardView(c: SourceCard, s: Source): HTMLElement {
  const rows: Array<[string, string | null]> = [["In breve", c.summary], ...COMPARE_FIELDS.map(([k, l]) => [l, c[k]] as [string, string | null])];
  const out = h("div", { class: "interp" },
    h("span", { class: "origin origin-interp" }, icon("chat"), `Interpretazione di Claude · ${new Date(c.at).toLocaleDateString("it-IT")}${c.pagesRead ? ` · pagine ${c.pagesRead[0]}–${c.pagesRead[1]}` : ""}`),
    h("dl", { class: "card-fields" }, rows.flatMap(([l, v]) => [h("dt", { text: l }), h("dd", { class: v ? undefined : "hint", text: v ?? "Non ricavabile dal testo" })])),
  );
  if (c.quotes.length) {
    out.append(h("h3", { class: "card-sub" }, icon("quote"), "Citazioni"));
    const ul = h("ul", { class: "quotes" });
    for (const q of c.quotes) {
      const where = q.check === "ok" ? `p. ${q.foundPage}` : q.check === "moved" ? `indicata p. ${q.page ?? "?"}, trovata a p. ${q.foundPage}` : q.page ? `indicata p. ${q.page}` : "";
      const transcribed = q.foundPage && s.transcribed.includes(q.foundPage);
      ul.append(h("li", { class: `quote q-${q.check}` },
        h("blockquote", { text: q.text }),
        h("div", { class: "quote-meta" },
          h("span", { class: `q-check q-check-${q.check}` }, icon(q.check === "ok" ? "check-circle" : q.check === "moved" ? "alert-triangle" : "x-circle"), QUOTE_CHECK_LABEL[q.check]),
          where ? h("span", { class: "num", text: where }) : null,
          transcribed ? h("span", { class: "hint", text: "pagina trascritta da Claude" }) : null,
          q.why ? h("span", { class: "hint", text: q.why }) : null,
        ),
      ));
    }
    out.append(ul, h("p", { class: "hint", text: "«Verificata» vuol dire che il codice ha trovato il testo esatto nel PDF alla pagina indicata. Le citazioni non trovate non vanno usate senza controllarle." }));
  }
  if (c.unreadablePages.length) out.append(h("p", { class: "hint", text: `Pagine che Claude non è riuscito a leggere: ${c.unreadablePages.join(", ")}.` }));
  return h("div", { class: "pad" }, out);
}

/* ---------------- domande alla biblioteca ---------------- */

function askPanel(): HTMLElement {
  const q = textarea(lastAnswer?.q ?? "", { rows: 2, placeholder: "Per esempio: quali fonti stimano il risparmio in bolletta di una comunità energetica, e di quanto?" });
  const out = h("div", { class: "ask-out", "aria-live": "polite" });
  const ask = button({ label: "Chiedi", icon: "chat", kind: "primary", size: "sm", onClick: () => void go() });
  const paintAnswer = (a: Answer) => {
    clear(out);
    out.append(h("div", { class: "interp" },
      h("span", { class: "origin origin-interp" }, icon("chat"), "Risposta di Claude dalle tue fonti"),
      h("div", { class: "ask-text", text: a.text }),
    ));
    if (a.consulted.length) {
      const byId = new Map<string, number[]>();
      for (const c of a.consulted) byId.set(c.id, [...(byId.get(c.id) ?? []), c.page]);
      out.append(h("div", { class: "ask-consulted" }, h("span", { class: "origin origin-data" }, icon("file-text"), "Pagine lette da Claude"),
        h("div", { class: "btn-row" }, [...byId].map(([id, pages]) => {
          const s = app.data.sources.find((x) => x.id === id);
          return s ? h("button", { type: "button", class: "chip chip-btn", onclick: () => { selected = id; location.hash = "#fonti"; window.dispatchEvent(new HashChangeEvent("hashchange")); } }, `${shortCite(s.data)}, p. ${pages.sort((x, y) => x - y).join(", ")}`) : null;
        }))));
    } else out.append(h("p", { class: "hint", text: "Claude non ha letto pagine delle tue fonti per questa risposta: trattala con cautela." }));
  };
  const go = async () => {
    const question = q.value.trim();
    if (!question) return;
    ask.disabled = true;
    clear(out);
    const live = h("div", { class: "interp" }, h("span", { class: "origin origin-interp" }, icon("chat"), "Claude sta cercando nelle tue fonti…"), h("div", { class: "ask-text" }));
    const status = h("p", { class: "hint" });
    out.append(live, status);
    try {
      const a = await askLibrary(question, { onText: (t) => { live.lastElementChild!.textContent = t; }, onTool: (m) => { status.textContent = m; } });
      lastAnswer = { q: question, a };
      paintAnswer(a);
    } catch (e) { clear(out); out.append(h("p", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("span", { text: (e as Error).message }))); }
    finally { ask.disabled = false; }
  };
  q.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void go(); } });
  if (lastAnswer) paintAnswer(lastAnswer.a);
  return panel({ title: "Chiedi alla biblioteca", icon: "chat", body: h("div", { class: "pad stack-sm" }, h("div", { class: "ask-row" }, q, ask), h("p", { class: "hint", text: "Claude risponde solo con le fonti che hanno il testo, citando autore e pagina. Ctrl+Invio per inviare." }), out) });
}

/* ---------------- dialoghi ---------------- */

function autoRead(id: string) {
  busy.set(id, "Leggo il PDF…");
  app.emit();
  readPdf(id, (m) => { busy.set(id, m); const el = document.querySelector(`[data-busy="${id}"]`); if (el) el.textContent = m; })
    .then((r) => { selected = r.id; toast(r.note, "ok", 4000); })
    .catch((e) => toast((e as Error).message, "warn", 6000))
    .finally(() => { busy.delete(id); app.emit(); });
}

/** Aggiunta di una fonte; con `attachTo` collega solo il PDF a una fonte esistente. */
export function openAddDialog(attachTo?: Doc<Source>): void {
  const area = h("div", { class: "stack-sm" });
  const seg = h("div", { class: "segmented", role: "group", "aria-label": "Da dove" });
  type Tab = "registry" | "drive" | "local" | "doi" | "manual";
  const tabs: Array<[Tab, string, string]> = attachTo
    ? [["drive", "PDF da Drive", "cloud"], ["local", "PDF dal computer", "folder"]]
    : [["registry", "Cerca nei registri", "search"], ["drive", "PDF da Drive", "cloud"], ["local", "Dal computer", "folder"], ["doi", "DOI", "link"], ["manual", "A mano", "edit"]];
  const done = (id: string, msg: string) => { dlg.close(); selected = id; toast(msg, "ok", 2500); };
  const attachOrAdd = async (file: Source["file"] & {}) => {
    if (attachTo) {
      await app.saveSource(attachTo.id, { ...attachTo.data, file });
      done(attachTo.id, "PDF collegato");
      if (canRead({ file })) autoRead(attachTo.id);
      return;
    }
    const id = await addFromFile(file);
    done(id, "Fonte aggiunta");
    if (canRead({ file })) autoRead(id);
  };
  const show = async (tab: Tab) => {
    seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.t === tab)));
    clear(area);
    if (tab === "registry") area.append(await registryTab((m) => addFromRegistry(m, "openalex").then((id) => { toast("Aggiunta alla biblioteca", "ok", 1500); return id; })));
    if (tab === "drive") area.append(drivePdfTab((f) => void attachOrAdd(driveFileToSource(f))));
    if (tab === "local") area.append(await localPdfTab((path, name) => void attachOrAdd({ localPath: path, fileName: name, mimeType: /\.pdf$/i.test(name) ? "application/pdf" : undefined })));
    if (tab === "doi") area.append(await doiTab(async (m) => { const dup = findDuplicate(m.doi, m.title); const id = dup?.id ?? await addFromRegistry(m, "crossref"); done(id, dup ? "Era già in biblioteca" : "Fonte aggiunta con i metadati di Crossref"); }));
    if (tab === "manual") area.append(manualTab(async (src) => { const id = await app.saveSource(null, src); done(id, "Fonte aggiunta"); }));
  };
  for (const [t, label, ic] of tabs) seg.append(h("button", { type: "button", dataset: { t }, onclick: () => void show(t) }, icon(ic), label));
  const dlg = openDialog({ title: attachTo ? "Collega il PDF della fonte" : "Aggiungi una fonte", wide: true, body: h("div", { class: "stack" }, seg, area), foot: [button({ label: "Chiudi", kind: "ghost", onClick: () => dlg.close() })] });
  void show(tabs[0][0]);
}

async function registryTab(onAdd: (m: RegistryMeta) => Promise<string>): Promise<HTMLElement> {
  const avail = await registryAvailable();
  const q = input("", { type: "search", placeholder: "Parole chiave, meglio in inglese: renewable energy community self-consumption" });
  const from = input("", { type: "number", placeholder: "Dal (anno)", min: "1900" });
  from.style.cssText = "flex: 0 0 120px; width: 120px";
  const results = h("ul", { class: "reg-list", "aria-live": "polite" });
  const go = async () => {
    const query = q.value.trim();
    if (!query) return;
    clear(results);
    results.append(skeletonRows(3));
    try {
      const r = await searchOpenAlex(query, { perPage: 12, fromYear: Number(from.value) || null });
      clear(results);
      results.append(h("li", { class: "hint", text: `${r.total.toLocaleString("it-IT")} risultati in OpenAlex, mostrati i primi ${r.results.length}. Metadati dal registro.` }));
      for (const m of r.results) results.append(registryRow(m, onAdd));
      if (!r.results.length) results.append(h("li", { class: "hint", text: "Nessun risultato: prova parole chiave diverse o in inglese." }));
    } catch (e) { clear(results); results.append(h("li", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("span", { text: (e as Error).message }))); }
  };
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void go(); } });
  const notice = avail ? null : h("div", { class: "notice", dataset: { kind: "info" } }, icon("monitor"), h("span", { text: "La ricerca nei registri usa il browser integrato dell'app desktop di Claude. Da qui puoi aggiungere fonti da Drive, dal DOI (anche questo nell'app desktop) o a mano." }));
  return h("div", { class: "stack-sm" }, notice, h("div", { class: "picker-row" }, q, from, button({ label: "Cerca", icon: "search", onClick: () => void go() })), results);
}

export function registryRow(m: RegistryMeta, onAdd: (m: RegistryMeta) => Promise<string>): HTMLElement {
  const dup = findDuplicate(m.doi, m.title);
  const add = button({ label: dup ? "In biblioteca" : "Aggiungi", icon: dup ? "check" : "plus", size: "sm", kind: dup ? "ghost" : "default", onClick: async () => {
    add.disabled = true;
    try { await onAdd(m); add.replaceChildren(icon("check"), h("span", { class: "label", text: "Aggiunta" })); } catch (e) { add.disabled = false; toast((e as Error).message, "crit"); }
  } });
  if (dup) add.disabled = true;
  return h("li", { class: "reg-item" },
    h("div", { class: "reg-main" },
      h("span", { class: "reg-title", text: m.title }),
      h("span", { class: "hint", text: [m.authors.slice(0, 3).join(", ") + (m.authors.length > 3 ? " et al." : ""), m.year, m.venue].filter(Boolean).join(" · ") }),
      h("span", { class: "reg-sub" }, m.doi ? h("span", { class: "mono", text: m.doi }) : h("span", { class: "hint", text: "senza DOI" }), m.citedBy != null ? h("span", { class: "num", text: `citata ${m.citedBy} volte` }) : null, m.oaUrl ? h("a", { href: m.oaUrl, target: "_blank", rel: "noopener noreferrer", text: "open access" }) : null),
    ),
    add,
  );
}

function drivePdfTab(onPick: (f: import("../runtime/mcpResult").DriveFile) => void): HTMLElement {
  const q = input("", { type: "search", placeholder: "Cerca PDF su Drive per nome" });
  const results = h("ul", { class: "pick-list" });
  let t: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    clear(results);
    results.append(skeletonRows(2));
    try {
      const files = await searchFiles({ name: q.value.trim() || undefined, mimeTypes: ["application/pdf"], pageSize: 15 });
      clear(results);
      if (!files.length) results.append(h("li", { class: "hint", text: "Nessun PDF trovato." }));
      for (const f of files) {
        const used = app.data.sources.some((s) => s.data.file?.fileId === f.id);
        results.append(h("li", null, h("button", { type: "button", class: "pick-item", disabled: used, onclick: () => onPick(f) }, icon("file-text"), h("span", { class: "pick-title", text: f.title }), h("span", { class: "hint", text: used ? "già in biblioteca" : "PDF" }))));
      }
    } catch (e) { clear(results); results.append(h("li", { class: "notice", dataset: { kind: "crit" } }, icon("alert-circle"), h("span", { text: (e as Error).message }))); }
  };
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(run, 350); });
  void run();
  return h("div", { class: "picker" }, q, results);
}

async function localPdfTab(onPick: (path: string, name: string) => void): Promise<HTMLElement> {
  const d = await cap("desktop");
  if (!d?.fs) return h("div", { class: "notice", dataset: { kind: "info" } }, icon("monitor"), h("span", { text: "I file del computer si collegano solo dall'app desktop di Thesis Manager. Da qui usa Drive, il DOI o l'inserimento a mano." }));
  const dir = input(app.data.project?.source?.localDir ?? "~/Documents", { placeholder: "Cartella, per esempio ~/Documents/Tesi/fonti" });
  const results = h("ul", { class: "pick-list" });
  const list = async () => {
    clear(results);
    try {
      const names = (await d.fs.readdir(dir.value.trim())).filter((e) => e.isFile && /\.pdf$/i.test(e.name)).map((e) => e.name).sort();
      if (!names.length) results.append(h("li", { class: "hint", text: "Nessun PDF in questa cartella." }));
      for (const name of names) results.append(h("li", null, h("button", { type: "button", class: "pick-item", onclick: () => onPick(joinPath(dir.value.trim(), name), name) }, icon("file-text"), h("span", { class: "pick-title", text: name }))));
    } catch (e) { results.append(h("li", { class: "hint", text: (e as Error).message.startsWith("ENOENT") ? "Cartella non trovata." : (e as Error).message })); }
  };
  dir.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void list(); } });
  return h("div", { class: "picker" }, h("div", { class: "picker-row" }, dir, button({ label: "Mostra i PDF", icon: "folder", onClick: () => void list() })), results);
}

async function doiTab(onFound: (m: RegistryMeta) => Promise<void>): Promise<HTMLElement> {
  const avail = await registryAvailable();
  const doi = input("", { placeholder: "10.1016/j.enpol.2021.112345 oppure https://doi.org/…" });
  const out = h("div");
  const go = async () => {
    clear(out);
    if (!normalizeDoi(doi.value)) { out.append(h("p", { class: "hint", text: "Il DOI ha la forma 10.xxxx/…" })); return; }
    out.append(skeletonRows(1));
    try {
      const m = await crossrefByDoi(doi.value);
      clear(out);
      out.append(registryRow(m, async (x) => { await onFound(x); return ""; }));
    } catch (e) { clear(out); out.append(h("p", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("span", { text: (e as Error).message }))); }
  };
  doi.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void go(); } });
  return h("div", { class: "stack-sm" }, avail ? null : h("div", { class: "notice", dataset: { kind: "info" } }, icon("monitor"), h("span", { text: "La verifica del DOI su Crossref funziona dall'app desktop di Claude. Da qui puoi inserire la fonte a mano: resterà segnata come non verificata." })),
    h("div", { class: "picker-row" }, doi, button({ label: "Cerca su Crossref", icon: "search", onClick: () => void go() })), out);
}

function metaForm(s: Source) {
  const title = input(s.title, { placeholder: "Titolo" });
  const authors = textarea(s.authors.join("\n"), { rows: 3, placeholder: "Un autore per riga: Nome Cognome" });
  const year = input(s.year, { type: "number", placeholder: "Anno", min: "1500" });
  const venue = input(s.venue, { placeholder: "Rivista, editore o convegno" });
  const type = select<SourceType>(s.type, Object.entries(SOURCE_TYPE_LABEL) as Array<[SourceType, string]>);
  const url = input(s.url ?? "", { placeholder: "https://…" });
  const grid = h("div", { class: "form-grid" }, field("Titolo", title, { span2: true }), field("Autori", authors, { span2: true }), field("Anno", year), field("Tipo", type), field("Dove è pubblicata", venue, { span2: true }), field("Indirizzo web", url, { span2: true }));
  const read = (): Partial<Source> => ({
    title: title.value.trim().slice(0, 400) || "Senza titolo",
    authors: authors.value.split("\n").map((a) => a.trim()).filter(Boolean).slice(0, 40),
    year: Number(year.value) > 1500 ? Math.round(Number(year.value)) : null,
    venue: venue.value.trim().slice(0, 300),
    type: type.value as SourceType,
    url: url.value.trim().startsWith("https://") ? url.value.trim() : null,
  });
  return { grid, read };
}

function manualTab(onSave: (s: Source) => Promise<void>): HTMLElement {
  const f = metaForm(sourceDefaults());
  return h("div", { class: "stack-sm" }, f.grid, h("p", { class: "hint", text: "Le fonti inserite a mano restano segnate come «non verificate» finché non aggiungi il DOI e la verifichi con Crossref." }),
    h("div", { class: "btn-row" }, button({ label: "Aggiungi", icon: "plus", kind: "primary", onClick: () => void onSave({ ...sourceDefaults(), ...f.read(), origin: "manual" }) })));
}

function openEditDialog(doc: Doc<Source>): void {
  const f = metaForm(doc.data);
  const warn = doc.data.origin === "crossref" || doc.data.origin === "openalex" ? h("div", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("span", { text: "I metadati vengono da un registro: se li cambi a mano, la fonte torna «non verificata»." })) : null;
  const dlg = openDialog({
    title: "Modifica i metadati", wide: true, body: h("div", { class: "stack" }, warn, f.grid),
    foot: [button({ label: "Annulla", kind: "ghost", onClick: () => dlg.close() }), button({ label: "Salva", kind: "primary", onClick: async () => {
      const patch = f.read();
      const cur = doc.data;
      const changed = (Object.keys(patch) as Array<keyof Source>).some((k) => JSON.stringify(patch[k]) !== JSON.stringify(cur[k]));
      dlg.close();
      await app.saveSource(doc.id, { ...cur, ...patch, origin: changed && (cur.origin === "crossref" || cur.origin === "openalex") ? "manual" : cur.origin }).catch((e) => toast((e as Error).message, "crit"));
    } })],
  });
}

function openDoiDialog(doc: Doc<Source>): void {
  const doi = input(doc.data.doi ?? "", { placeholder: "10.xxxx/…" });
  const msg = h("div");
  const dlg = openDialog({
    title: "Verifica con Crossref",
    body: h("div", { class: "stack-sm" }, field("DOI", doi), h("p", { class: "hint", text: "L'app chiede a Crossref i metadati di questo DOI e sostituisce titolo, autori, anno e rivista. Funziona nell'app desktop di Claude." }), msg),
    foot: [button({ label: "Annulla", kind: "ghost", onClick: () => dlg.close() }), button({ label: "Verifica", kind: "primary", onClick: async () => {
      clear(msg);
      const d = normalizeDoi(doi.value);
      if (!d) { msg.append(h("p", { class: "hint", text: "Il DOI ha la forma 10.xxxx/…" })); return; }
      msg.append(skeletonRows(1));
      try { await verifyDoi(doc.id, d); dlg.close(); toast("Metadati presi da Crossref", "ok"); }
      catch (e) {
        clear(msg);
        msg.append(h("p", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("span", { text: (e as Error).message })));
        msg.append(button({ label: "Salva solo il DOI, senza verifica", size: "sm", kind: "ghost", onClick: async () => { await app.saveSource(doc.id, { ...doc.data, doi: d, url: doc.data.url ?? `https://doi.org/${d}` }); dlg.close(); } }));
      }
    } })],
  });
}

function openPagesDialog(doc: Doc<Source>): void {
  const body = h("div", { class: "pages-view" }, skeletonRows(4));
  const nav = h("div", { class: "btn-row" });
  let page = 1;
  let pages: string[] = [];
  const paint = () => {
    clear(body);
    const t = pages[page - 1] ?? "";
    const transcribed = doc.data.transcribed.includes(page);
    body.append(h("p", { class: "origin origin-data" }, icon("file-text"), transcribed ? `Pagina ${page} di ${pages.length} · trascritta da Claude dall'immagine` : `Pagina ${page} di ${pages.length} · testo estratto dal PDF`), h("pre", { class: "page-text", text: t.trim() || "(pagina senza testo)" }));
    clear(nav);
    const prev = button({ label: "Precedente", icon: "chevron-left", size: "sm", kind: "ghost", onClick: () => { page--; paint(); } });
    const next = button({ label: "Successiva", icon: "chevron-right", size: "sm", kind: "ghost", onClick: () => { page++; paint(); } });
    prev.disabled = page <= 1;
    next.disabled = page >= pages.length;
    const jump = input(page, { type: "number", min: "1" });
    jump.style.width = "80px";
    jump.addEventListener("change", () => { const n = Math.round(Number(jump.value)); if (n >= 1 && n <= pages.length) { page = n; paint(); } });
    nav.append(prev, jump, next);
  };
  loadPages(doc.id).then((p) => { pages = p; paint(); }).catch((e) => { clear(body); body.append(h("p", { class: "hint", text: (e as Error).message })); });
  const dlg = openDialog({ title: doc.data.title, wide: true, body: h("div", { class: "stack-sm" }, nav, body), foot: [button({ label: "Chiudi", kind: "ghost", onClick: () => dlg.close() })] });
}

/* ---------------- esportazione e confronto ---------------- */

export function openExport(list: Source[]): void {
  type Fmt = "bib" | "ris";
  let fmt: Fmt = "bib";
  const pre = h("textarea", { class: "input mono export-text", rows: 12, readonly: true });
  const paint = () => { pre.value = fmt === "bib" ? toBibtex(list) : toRis(list); };
  const fmtSel = select<Fmt>(fmt, [["bib", "BibTeX (.bib)"], ["ris", "RIS (.ris)"]], (v) => { fmt = v; paint(); });
  paint();
  const name = () => `bibliografia-${new Date().toISOString().slice(0, 10)}.${fmt}`;
  const mime = () => (fmt === "bib" ? "application/x-bibtex" : "application/x-research-info-systems");
  const unverified = list.filter((s) => s.origin === "document" || s.origin === "manual").length;
  const folder = app.data.project?.driveFolderId;
  const dlg = openDialog({
    title: `Esporta ${list.length} ${list.length === 1 ? "fonte" : "fonti"}`, wide: true,
    body: h("div", { class: "stack-sm" }, field("Formato", fmtSel),
      unverified ? h("div", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("span", { text: `${unverified} ${unverified === 1 ? "fonte ha" : "fonti hanno"} metadati non verificati: controllale prima di usarle in bibliografia.` })) : null,
      pre),
    foot: [
      button({ label: "Copia", icon: "copy", onClick: async () => { try { await navigator.clipboard.writeText(pre.value); toast("Copiato negli appunti", "ok", 1500); } catch { pre.select(); toast("Premi Ctrl+C per copiare", "info", 2500); } } }),
      ...(folder ? [button({ label: "Salva su Drive", icon: "cloud", onClick: async () => { try { const n = await saveTextToDrive(name(), pre.value, "text/plain"); toast(`Creato «${n}» nella cartella del progetto`, "ok", 3000); } catch (e) { toast((e as Error).message, "crit"); } } })] : []),
      button({ label: "Scarica", icon: "download", onClick: async () => { try { const r = await saveToComputer(name(), pre.value, mime()); if (r === "txt") toast("Salvato come .txt: rinominalo in ." + fmt, "info", 4000); } catch (e) { toast((e as Error).message, "crit"); } } }),
      h("span", { class: "spacer" }),
      button({ label: "Chiudi", kind: "ghost", onClick: () => dlg.close() }),
    ],
  });
}

function openCompare(list: Source[]): void {
  const fields = new Set(COMPARE_FIELDS.map((f) => f[0]));
  const tableHost = h("div", { class: "table-scroll" });
  const withoutCard = list.filter((s) => !s.card);
  const rows = () => {
    const keys = COMPARE_FIELDS.filter((f) => fields.has(f[0]));
    return [["Fonte", ...keys.map((k) => k[1])], ...compareRows(list, keys.map((k) => k[0]))];
  };
  const paint = () => {
    clear(tableHost);
    const [head, ...body] = rows();
    tableHost.append(h("table", { class: "mat-table cmp-table" }, h("thead", null, h("tr", null, head.map((c) => h("th", { text: c })))), h("tbody", null, body.map((r) => h("tr", null, r.map((c, i) => h(i ? "td" : "th", { text: c })))))));
  };
  const toggles = h("div", { class: "btn-row" }, COMPARE_FIELDS.map(([k, l]) => {
    const b = h("button", { type: "button", class: "src-ch", "aria-pressed": "true", onclick: () => { if (fields.has(k)) fields.delete(k); else fields.add(k); b.setAttribute("aria-pressed", String(fields.has(k))); b.replaceChildren(icon(fields.has(k) ? "check" : "plus"), l); paint(); } }, icon("check"), l);
    return b;
  }));
  paint();
  const folder = app.data.project?.driveFolderId;
  const dlg = openDialog({
    title: "Confronto tra fonti", wide: true,
    body: h("div", { class: "stack-sm" },
      h("span", { class: "origin origin-interp" }, icon("chat"), "Dalle schede scritte da Claude"),
      withoutCard.length ? h("div", { class: "notice", dataset: { kind: "info" } }, icon("info"), h("span", { text: `${withoutCard.length} ${withoutCard.length === 1 ? "fonte non ha" : "fonti non hanno"} ancora la scheda: le loro celle restano vuote.` })) : null,
      toggles, tableHost),
    foot: [
      button({ label: "Copia come tabella", icon: "copy", onClick: async () => { try { await navigator.clipboard.writeText(toMarkdownTable(rows())); toast("Tabella copiata (Markdown)", "ok", 1500); } catch { toast("Copia non consentita in questa vista", "warn"); } } }),
      ...(folder ? [button({ label: "Salva CSV su Drive", icon: "cloud", onClick: async () => { try { const n = await saveTextToDrive(`confronto-fonti-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows()), "text/csv"); toast(`Creato «${n}»`, "ok"); } catch (e) { toast((e as Error).message, "crit"); } } })] : []),
      button({ label: "Scarica CSV", icon: "download", onClick: async () => { try { await saveToComputer(`confronto-fonti-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows()), "text/csv"); } catch (e) { toast((e as Error).message, "crit"); } } }),
      h("span", { class: "spacer" }),
      button({ label: "Chiudi", kind: "ghost", onClick: () => dlg.close() }),
    ],
  });
}

/** Pannello «Fonti» nel capitolo della tesi. */
export function chapterSourcesPanel(chapterId: string, go: () => void): HTMLElement {
  const list = app.data.sources.filter((s) => s.data.chapterIds.includes(chapterId));
  const body = list.length
    ? h("ul", { class: "rows" }, list.map((s) => h("li", { class: "row interactive", onclick: () => { selectSource(s.id, ""); go(); } },
      h("div", { class: "row-main" }, h("span", { class: "row-title", text: s.data.title }), h("span", { class: "row-sub" }, h("span", { text: shortCite(s.data) }), readingTag(s.data.status))),
    )))
    : h("p", { class: "empty-text pad", text: "Nessuna fonte collegata a questo capitolo. In Fonti, apri una fonte e scegli i capitoli in cui la usi." });
  return panel({ title: "Fonti", icon: "sources", count: list.length || undefined, body, flush: true, actions: [button({ label: "Vai alle fonti", icon: "arrow-up-right", size: "sm", kind: "ghost", onClick: () => { selectSource(list[0]?.id ?? null, chapterId); go(); } })] });
}
