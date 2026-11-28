/**
 * Pagina «Sto iniziando la tesi»: argomento, obiettivo e documentazione → proposta di indice e di
 * ricerche (Claude) → fonti dai registri → piano a ritroso (codice). Ogni passo è una proposta.
 */
import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { panel, button, skeletonRows } from "../ui/widgets";
import { field, input, textarea, select, dayOrNull } from "../ui/form";
import { openDialog, confirmDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import { readLocalFile, readDriveFile, propose, planFor, addPlanTasks, createThesisDoc, type StartDoc } from "../app/start";
import { addFromRegistry } from "../app/sources";
import { searchOpenAlex, registryAvailable } from "../sources/registry";
import { searchFiles, MIME } from "../sources/drive";
import { registryRow } from "./sources";
import { outlineMarkdown, type StartProposal, type OutlineChapter } from "../core/startPlan";
import { fmtDayShort } from "../core/format";

/** Testi letti in questa sessione (non si salvano: nel database restano solo nomi e lunghezze). */
let docs: StartDoc[] = [];
let working = false;

export function renderStart(root: HTMLElement, on: { repaint: () => void; go: (r: "piano" | "fonti" | "impostazioni") => void; useDoc: (f: { id: string; title: string }) => void }): void {
  clear(root);
  const st = app.data.start;
  const proposal = st?.proposal ?? null;
  root.append(
    h("div", { class: "start-intro" },
      h("p", { class: "lead", text: "Se stai iniziando o non sai bene da dove partire: descrivi argomento e obiettivo, aggiungi la documentazione che hai (bando, appunti, articoli, indicazioni del relatore). Claude propone un indice e le ricerche da fare; le fonti arrivano solo dai registri OpenAlex e Crossref; il piano lo calcola l'app a ritroso dalla consegna." }),
      h("ol", { class: "start-steps" }, ["Da dove parti", "Indice proposto", "Fonti dai registri", "Piano a ritroso"].map((s, i) => h("li", { class: proposal || i === 0 ? "is-on" : undefined }, h("span", { class: "num", text: String(i + 1) }), s))),
    ),
    inputPanel(on.repaint),
  );
  if (!proposal) return;
  root.append(outlinePanel(proposal, on), sourcesPanel(proposal), planPanel(proposal, on));
}

/* ---------------- 1. da dove parti ---------------- */

function inputPanel(repaint: () => void): HTMLElement {
  const st = app.data.start;
  const topic = input(st?.topic ?? app.data.project?.title ?? "", { placeholder: "Per esempio: comunità energetiche rinnovabili in un condominio" });
  const goal = textarea(st?.goal ?? "", { rows: 3, placeholder: "Che cosa vuoi dimostrare, progettare o valutare? Anche in modo approssimativo." });
  const constraints = textarea(st?.constraints ?? "", { rows: 2, placeholder: "Indicazioni del relatore, metodi o software da usare, dati disponibili, lunghezza attesa…" });
  const list = h("ul", { class: "start-docs" });
  const paintDocs = () => {
    clear(list);
    const shown = docs.length ? docs.map((d) => ({ name: d.name, chars: d.text.length, live: true })) : (st?.docs ?? []).map((d) => ({ ...d, live: false }));
    if (!shown.length) list.append(h("li", { class: "hint", text: "Nessun documento: la proposta si baserà solo su quello che scrivi qui sopra." }));
    for (const d of shown) list.append(h("li", { class: "start-doc" }, icon("file-text"), h("span", { class: "grow", text: d.name }), h("span", { class: "hint num", text: d.live ? d.chars < 1000 ? `${d.chars} caratteri` : `${Math.round(d.chars / 1000)}k caratteri` : "letto in una sessione precedente" }),
      d.live ? button({ label: "Togli", icon: "close", size: "sm", kind: "ghost", iconOnly: true, onClick: () => { docs = docs.filter((x) => x.name !== d.name); paintDocs(); } }) : null));
  };
  paintDocs();
  const fi = h("input", { type: "file", multiple: true, accept: ".pdf,.docx,.txt,.md", class: "sr-only", id: "start-files" });
  fi.addEventListener("change", async () => {
    for (const f of Array.from(fi.files ?? [])) {
      try { docs = [...docs.filter((d) => d.name !== f.name), await readLocalFile(f)]; } catch (e) { toast(`${f.name}: ${(e as Error).message}`, "warn"); }
    }
    fi.value = "";
    paintDocs();
  });
  const go = button({ label: app.data.start?.proposal ? "Rifai la proposta" : "Proponi indice e ricerche", icon: "chat", kind: "primary", onClick: async () => {
    if (working) return;
    if (!topic.value.trim() && !goal.value.trim()) { toast("Scrivi almeno l'argomento o l'obiettivo.", "warn"); return; }
    if (app.data.start?.proposal && !(await confirmDialog({ title: "Rifare la proposta?", text: "La proposta attuale, con le modifiche che hai fatto all'indice, viene sostituita.", ok: "Rifai" }))) return;
    working = true;
    go.disabled = true;
    go.replaceChildren(h("span", { class: "spinner", "aria-hidden": "true" }), h("span", { class: "label", text: "Claude legge e propone…" }));
    try {
      const p = await propose({ topic: topic.value.trim(), goal: goal.value.trim(), constraints: constraints.value.trim(), docs });
      await app.saveStart({ topic: topic.value.trim(), goal: goal.value.trim(), constraints: constraints.value.trim(), docs: docs.map((d) => ({ name: d.name, chars: d.text.length })), proposal: p, proposedAt: new Date().toISOString() });
      toast("Proposta pronta: rivedila e correggila", "ok");
    } catch (e) { toast((e as Error).message, "crit", 7000); }
    finally { working = false; repaint(); }
  } });
  return panel({
    title: "Da dove parti", icon: "flag",
    body: h("div", { class: "pad stack" },
      h("div", { class: "form-grid" }, field("Argomento", topic, { span2: true }), field("Obiettivo", goal, { span2: true }), field("Vincoli e indicazioni", constraints, { span2: true })),
      h("div", { class: "stack-sm" },
        h("div", { class: "start-doc-head" }, h("span", { class: "eyebrow", text: "Documentazione" }), h("div", { class: "btn-row" },
          h("label", { class: "btn btn-sm", for: "start-files", tabindex: "0" }, icon("upload"), "Dal computer"), fi,
          button({ label: "Da Drive", icon: "cloud", size: "sm", onClick: () => openDrivePick((d) => { docs = [...docs.filter((x) => x.name !== d.name), d]; paintDocs(); }) }))),
        list,
        h("p", { class: "hint", text: "PDF, Word, testo o Google Doc. I testi servono solo per la proposta: non vengono salvati nel database." }),
      ),
      h("div", { class: "btn-row" }, go),
    ),
  });
}

function openDrivePick(onRead: (d: StartDoc) => void): void {
  const q = input("", { type: "search", placeholder: "Cerca documenti per nome" });
  const results = h("ul", { class: "pick-list" });
  let t: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    clear(results);
    results.append(skeletonRows(2));
    try {
      const files = await searchFiles({ name: q.value.trim() || undefined, mimeTypes: [MIME.gdoc, MIME.docx, "application/pdf", "text/plain", "text/markdown"], pageSize: 15 });
      clear(results);
      if (!files.length) results.append(h("li", { class: "hint", text: "Nessun documento trovato." }));
      for (const f of files) {
        const b = h("button", { type: "button", class: "pick-item", onclick: async () => {
          b.disabled = true;
          b.lastElementChild!.textContent = "leggo…";
          try { onRead(await readDriveFile(f)); dlg.close(); } catch (e) { b.disabled = false; b.lastElementChild!.textContent = ""; toast((e as Error).message, "crit"); }
        } }, icon("file-text"), h("span", { class: "pick-title", text: f.title }), h("span", { class: "hint" }));
        results.append(h("li", null, b));
      }
    } catch (e) { clear(results); results.append(h("li", { class: "notice", dataset: { kind: "crit" } }, icon("alert-circle"), h("span", { text: (e as Error).message }))); }
  };
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(run, 350); });
  void run();
  const dlg = openDialog({ title: "Documentazione da Drive", body: h("div", { class: "picker" }, q, results), foot: [button({ label: "Chiudi", kind: "ghost", onClick: () => dlg.close() })] });
}

/* ---------------- 2. indice ---------------- */

function outlinePanel(proposal: StartProposal, on: { repaint: () => void; useDoc: (f: { id: string; title: string }) => void }): HTMLElement {
  const chapters: OutlineChapter[] = proposal.chapters.map((c) => ({ ...c, objectives: [...c.objectives], sections: [...c.sections] }));
  const persist = () => app.saveStart({ proposal: { ...proposal, chapters } }).catch((e) => toast((e as Error).message, "crit"));
  const list = h("ol", { class: "outline" });
  const paint = () => {
    clear(list);
    chapters.forEach((c, i) => {
      const title = input(c.title, { onChange: (v) => { c.title = v.trim() || c.title; void persist(); } });
      title.setAttribute("aria-label", `Titolo del capitolo ${i + 1}`);
      const weight = select<string>(String(c.weight), [["1", "Impegno 1"], ["2", "Impegno 2"], ["3", "Impegno 3"], ["4", "Impegno 4"], ["5", "Impegno 5"]], (v) => { c.weight = Number(v); void persist(); on.repaint(); });
      const obj = textarea(c.objectives.join("\n"), { rows: Math.max(2, c.objectives.length), placeholder: "Un obiettivo per riga", onChange: (v) => { c.objectives = v.split("\n").map((x) => x.trim()).filter(Boolean); void persist(); } });
      const sec = textarea(c.sections.join("\n"), { rows: Math.max(2, c.sections.length), placeholder: "Un paragrafo per riga", onChange: (v) => { c.sections = v.split("\n").map((x) => x.trim()).filter(Boolean); void persist(); } });
      const up = button({ label: "Sposta su", icon: "chevron-left", size: "sm", kind: "ghost", iconOnly: true, onClick: () => { [chapters[i - 1], chapters[i]] = [chapters[i], chapters[i - 1]]; void persist(); paint(); } });
      up.disabled = i === 0;
      up.querySelector(".icon")?.classList.add("rot-90");
      list.append(h("li", { class: "outline-ch" },
        h("div", { class: "outline-head" }, h("span", { class: "num outline-n", text: String(i + 1) }), title, weight, up,
          button({ label: "Togli il capitolo", icon: "trash", size: "sm", kind: "ghost", iconOnly: true, onClick: () => { chapters.splice(i, 1); void persist(); paint(); } })),
        h("div", { class: "outline-body" }, field("Obiettivi", obj), field("Paragrafi", sec)),
      ));
    });
  };
  paint();
  const add = button({ label: "Aggiungi un capitolo", icon: "plus", size: "sm", kind: "ghost", onClick: () => { chapters.push({ title: "Nuovo capitolo", objectives: [], sections: [], weight: 3 }); void persist(); paint(); } });
  const hasSource = !!app.data.project?.source;
  const created = app.data.start?.docCreatedAt;
  const actions = h("div", { class: "btn-row" },
    button({ label: "Copia l'indice", icon: "copy", size: "sm", onClick: async () => { try { await navigator.clipboard.writeText(outlineMarkdown(app.data.project?.title || "Tesi", chapters)); toast("Indice copiato (Markdown)", "ok", 1500); } catch { toast("Copia non consentita in questa vista", "warn"); } } }),
    button({ label: created ? "Crea un altro documento su Drive" : "Crea il documento della tesi su Drive", icon: "cloud", size: "sm", onClick: async () => {
      const ok = await confirmDialog({ title: "Creare il documento della tesi?", text: `L'app crea un Google Doc NUOVO${app.data.project?.driveFolderName ? ` nella cartella «${app.data.project.driveFolderName}»` : " nel tuo Drive"} con questo indice come intestazioni. Nessun documento esistente viene toccato.`, ok: "Crea il documento" });
      if (!ok) return;
      try {
        const f = await createThesisDoc({ ...proposal, chapters });
        toast(`Creato «${f.title}»`, "ok");
        if (!hasSource || await confirmDialog({ title: "Usarlo come documento della tesi?", text: "Da ora l'app leggerà questo documento per capitoli, parole e commenti.", ok: "Usalo" })) on.useDoc(f);
      } catch (e) { toast((e as Error).message, "crit", 7000); }
    } }),
  );
  return panel({
    title: "Indice proposto", icon: "thesis", cls: "suggestion",
    body: h("div", { class: "pad stack" },
      h("span", { class: "origin origin-suggestion" }, icon("compass"), `Proposta di Claude${app.data.start?.proposedAt ? ` · ${new Date(app.data.start.proposedAt).toLocaleDateString("it-IT")}` : ""} · modificala liberamente, le modifiche si salvano`),
      proposal.questions.length ? h("div", null, h("span", { class: "eyebrow", text: "Domande di ricerca" }), h("ul", { class: "plain-list" }, proposal.questions.map((q) => h("li", { text: q })))) : null,
      list, h("div", { class: "btn-row" }, add),
      proposal.assumptions.length ? h("details", { class: "assumptions" }, h("summary", { text: `Ipotesi fatte da Claude (${proposal.assumptions.length})` }), h("ul", { class: "plain-list" }, proposal.assumptions.map((a) => h("li", { text: a })))) : null,
      actions,
    ),
  });
}

/* ---------------- 3. fonti ---------------- */

function sourcesPanel(proposal: StartProposal): HTMLElement {
  const body = h("div", { class: "pad stack-sm" });
  const results = h("ul", { class: "reg-list", "aria-live": "polite" });
  void registryAvailable().then((avail) => {
    body.append(...[
      h("span", { class: "origin origin-data" }, icon("database"), "Risultati dai registri OpenAlex e Crossref, non da Claude"),
      avail ? null : h("div", { class: "notice", dataset: { kind: "info" } }, icon("monitor"), h("span", { text: "La ricerca nei registri si fa dall'app desktop di Claude. Da qui puoi aprire le stesse ricerche su openalex.org." })),
      h("div", { class: "btn-row" }, proposal.queries.map((qq) => avail
        ? button({ label: qq, icon: "search", size: "sm", onClick: async () => {
          clear(results);
          results.append(skeletonRows(3));
          try {
            const r = await searchOpenAlex(qq, { perPage: 8 });
            clear(results);
            results.append(h("li", { class: "hint", text: `«${qq}»: ${r.total.toLocaleString("it-IT")} risultati, i primi ${r.results.length}.` }));
            for (const m of r.results) results.append(registryRow(m, (x) => addFromRegistry(x, "openalex")));
          } catch (e) { clear(results); results.append(h("li", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("span", { text: (e as Error).message }))); }
        } })
        : h("a", { class: "btn btn-sm", href: `https://openalex.org/works?search=${encodeURIComponent(qq)}`, target: "_blank", rel: "noopener noreferrer" }, icon("arrow-up-right"), h("span", { text: qq })))),
      results,
      h("p", { class: "hint", text: "Le fonti aggiunte vanno in Fonti come «da leggere». Le ricerche sono proposte da Claude: cambiale o aggiungine in Fonti → Aggiungi → Cerca nei registri." }),
    ].filter((x): x is HTMLElement => !!x));
  });
  return panel({ title: "Fonti dai registri", icon: "sources", body });
}

/* ---------------- 4. piano ---------------- */

function planPanel(proposal: StartProposal, on: { repaint: () => void; go: (r: "piano" | "fonti" | "impostazioni") => void }): HTMLElement {
  const body = h("div", { class: "pad stack-sm" });
  const deadline = app.data.project?.deadline;
  if (!deadline) {
    const d = input("", { type: "date" });
    body.append(h("p", { class: "empty-text", text: "Per calcolare il piano serve la data di consegna." }),
      h("div", { class: "picker-row" }, d, button({ label: "Salva la data", icon: "calendar", onClick: async () => { const v = dayOrNull(d.value); if (!v) return; await app.saveProject({ deadline: v }); on.repaint(); } })));
    return panel({ title: "Piano a ritroso", icon: "calendar", body });
  }
  const plan = planFor(proposal)!;
  body.append(h("span", { class: "origin origin-data" }, icon("calendar"), `Calcolato dall'app: ${plan.days} giorni alla consegna del ${fmtDayShort(new Date(deadline))}`));
  if (plan.warning) body.append(h("div", { class: "notice", dataset: { kind: "warn" } }, icon("alert-triangle"), h("span", { text: plan.warning })));
  if (plan.tasks.length) {
    body.append(h("div", { class: "table-scroll" }, h("table", { class: "plan-table" },
      h("thead", null, h("tr", null, h("th", { text: "Entro il" }), h("th", { text: "Attività" }), h("th", { text: "Tempo stimato" }))),
      h("tbody", null, plan.tasks.map((t) => h("tr", { class: `ph-${t.phase}` }, h("td", { class: "num", text: fmtDayShort(new Date(t.due)) }), h("td", { text: t.title }), h("td", { class: "num", text: `${Math.round(t.estimateMin / 60)} h` })))),
    )));
    body.append(h("p", { class: "hint", text: "Fonti nel primo 20% del tempo, stesura fino al 75% in proporzione all'impegno (introduzione e conclusioni per ultime), revisione con il relatore fino al 90%, poi chiusura e margine." }));
    const created = app.data.start?.tasksCreatedAt;
    body.append(h("div", { class: "btn-row" },
      button({ label: created ? "Aggiungi di nuovo al Piano" : `Aggiungi ${plan.tasks.length} attività al Piano`, icon: "plus", kind: created ? "ghost" : "primary", onClick: async () => {
        if (created && !(await confirmDialog({ title: "Aggiungere di nuovo?", text: `Le attività del piano sono già state aggiunte il ${new Date(created).toLocaleDateString("it-IT")}: aggiungendole di nuovo avrai dei doppioni.`, ok: "Aggiungi comunque" }))) return;
        try { const n = await addPlanTasks(proposal); toast(`${n} attività aggiunte al Piano`, "ok"); on.repaint(); } catch (e) { toast((e as Error).message, "crit"); }
      } }),
      created ? button({ label: "Vai al Piano", icon: "plan", kind: "ghost", onClick: () => on.go("piano") }) : null,
    ));
  }
  return panel({ title: "Piano a ritroso", icon: "calendar", body });
}
