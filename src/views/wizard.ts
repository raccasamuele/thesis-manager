/**
 * Procedura guidata del primo avvio (PLAN §2.4): dati della tesi (si possono lasciare vuoti),
 * sorgente del testo, cartella del progetto su Drive (facoltativa, creata solo con un clic
 * esplicito). Riutilizzata in Impostazioni per cambiare sorgente o cartella.
 */
import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { button, skeletonRows } from "../ui/widgets";
import { field, input, numOrNull, dayOrNull } from "../ui/form";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import { cap } from "../runtime/caps";
import { searchFiles, createFolder, MIME } from "../sources/drive";
import { SOURCE_LABEL, ACCEPT, isThesisFile, joinPath } from "../sources/adapters";
import { setManualFile } from "../app/sync";
import { newProject, type Project, type SourceConfig, type SourceKind } from "../data/schema";
import type { DriveFile } from "../runtime/mcpResult";

type Step = "thesis" | "source" | "folder";
const STEPS: Array<[Step, string]> = [["thesis", "La tesi"], ["source", "Il testo"], ["folder", "Cartella su Drive"]];

export interface WizardOpts {
  /** Solo alcuni passi (per esempio da Impostazioni). */
  only?: Step[];
  onDone: (p: Project, startSync: boolean) => void;
  onCancel?: () => void;
}

export async function renderWizard(root: HTMLElement, opts: WizardOpts): Promise<void> {
  const [mcp, desktop] = await Promise.all([cap("mcp"), cap("desktop")]);
  const hasDrive = !!mcp;
  const hasFs = !!desktop?.fs;
  const draft: Project = structuredClone(app.data.project ?? newProject());
  const steps = STEPS.filter(([s]) => !opts.only || opts.only.includes(s));
  let i = 0;

  const render = () => {
    clear(root);
    const [step, label] = steps[i];
    const body = h("div", { class: "wizard-body" });
    const next = button({ label: i === steps.length - 1 ? "Fine" : "Avanti", kind: "primary", icon: i === steps.length - 1 ? "check" : "chevron-right", onClick: () => go(1) });
    root.append(
      h(
        "section",
        { class: "wizard", "aria-labelledby": "wiz-title" },
        h("header", { class: "wizard-head" },
          steps.length > 1 ? h("ol", { class: "wizard-steps", "aria-label": "Passi" }, steps.map(([, l], k) => h("li", { class: k < i ? "done" : k === i ? "current" : undefined, "aria-current": k === i ? "step" : undefined }, h("span", { class: "num", text: String(k + 1) }), l))) : null,
          h("h1", { id: "wiz-title", class: "wizard-title", text: TITLES[step] }),
          h("p", { class: "wizard-lead", text: LEADS[step] }),
        ),
        body,
        h("footer", { class: "wizard-foot" },
          i > 0 ? button({ label: "Indietro", kind: "ghost", icon: "chevron-left", onClick: () => go(-1) }) : opts.onCancel ? button({ label: "Annulla", kind: "ghost", onClick: opts.onCancel }) : h("span"),
          h("span", { class: "spacer" }),
          next,
        ),
      ),
    );
    if (step === "thesis") thesisStep(body);
    if (step === "source") sourceStep(body);
    if (step === "folder") folderStep(body);
    (root.querySelector<HTMLElement>(".wizard-body input, .wizard-body button") ?? next).focus();
    void label;
  };

  const go = (d: number) => {
    if (d > 0 && i === steps.length - 1) {
      draft.setupDone = true;
      opts.onDone(draft, !!draft.source);
      return;
    }
    i = Math.max(0, Math.min(steps.length - 1, i + d));
    render();
  };

  /* ---------- 1. dati della tesi ---------- */
  const thesisStep = (body: HTMLElement) => {
    const set = <K extends keyof Project>(k: K) => (v: Project[K]) => { draft[k] = v; };
    body.append(
      h("div", { class: "form-grid" },
        field("Titolo della tesi", input(draft.title, { placeholder: "Anche provvisorio", onInput: set("title") }), { span2: true }),
        field("Corso di laurea", input(draft.course, { onInput: set("course") })),
        field("Ateneo", input(draft.university, { onInput: set("university") })),
        field("Relatore", input(draft.supervisor, { onInput: set("supervisor") })),
        field("Correlatore", input(draft.cosupervisor, { onInput: set("cosupervisor") })),
        field("Inizio del lavoro", input(draft.startDate, { type: "date", onInput: (v) => (draft.startDate = dayOrNull(v)) })),
        field("Consegna", input(draft.deadline, { type: "date", onInput: (v) => (draft.deadline = dayOrNull(v)) }), { hint: "Serve per il conto alla rovescia in Home." }),
        field("Obiettivo di parole (tutta la tesi)", input(draft.targetWords, { type: "number", min: "0", step: "500", placeholder: "Per esempio 25000", onInput: (v) => (draft.targetWords = numOrNull(v)) }), { hint: "Facoltativo: si divide tra i capitoli e si cambia capitolo per capitolo." }),
      ),
      h("p", { class: "hint", text: "Tutto si può lasciare vuoto e completare dopo in Impostazioni." }),
    );
  };

  /* ---------- 2. sorgente ---------- */
  const sourceStep = (body: HTMLElement) => {
    const detail = h("div", { class: "source-detail" });
    if (!opts.only) body.append(h("div", { class: "notice", dataset: { kind: "info" } }, icon("flag"), h("span", { text: "Non hai ancora un documento? Puoi saltare questo passo: nella pagina «Sto iniziando la tesi» Claude ti propone un indice e l'app crea il documento su Drive." })));
    const kinds: Array<{ kind: SourceKind; icon: string; text: string; ok: boolean; why?: string }> = [
      { kind: "gdoc", icon: "file-text", text: "Il documento su Google Drive. Legge intestazioni e commenti del relatore.", ok: hasDrive, why: "Collega Google Drive in claude.ai → Impostazioni → Connettori." },
      { kind: "docx-drive", icon: "cloud", text: "Un file .docx salvato su Google Drive.", ok: hasDrive, why: "Collega Google Drive in claude.ai → Impostazioni → Connettori." },
      { kind: "local", icon: "folder", text: "Un file .docx in una cartella del computer.", ok: hasFs, why: "Solo nell'app desktop di Thesis Manager (installala dall'app di Claude)." },
      { kind: "manual", icon: "upload", text: "Carichi il file a mano quando vuoi aggiornare i conteggi.", ok: true },
    ];
    let chosen: SourceKind | null = draft.source?.kind ?? null;
    const cards = h("div", { class: "option-grid", role: "radiogroup", "aria-label": "Sorgente della tesi" });
    const paint = () => {
      clear(cards);
      for (const k of kinds) {
        const b = h("button", { type: "button", class: "option-card", role: "radio", "aria-checked": String(chosen === k.kind), disabled: !k.ok, onclick: () => { chosen = k.kind; paint(); showDetail(); } },
          h("span", { class: "option-icon" }, icon(k.icon)),
          h("span", { class: "option-text" }, h("b", { text: SOURCE_LABEL[k.kind] }), h("span", { text: k.ok ? k.text : k.why ?? "" })),
          h("span", { class: "option-radio", "aria-hidden": "true" }),
        );
        cards.append(b);
      }
    };
    const current = h("div", { class: "source-current" });
    const showCurrent = () => {
      clear(current);
      const s = draft.source;
      if (s) current.append(h("div", { class: "notice", dataset: { kind: "info" } }, icon("check-circle"), h("span", { text: `Scelto: ${SOURCE_LABEL[s.kind]} · ${s.fileName ?? s.localFile ?? ""}` })));
    };
    const pick = (s: SourceConfig) => { draft.source = s; showCurrent(); toast("Sorgente scelta", "ok", 1800); };
    const showDetail = () => {
      clear(detail);
      if (chosen === "gdoc" || chosen === "docx-drive") detail.append(drivePicker(chosen === "gdoc" ? [MIME.gdoc] : [MIME.docx], (f) => pick({ kind: chosen as SourceKind, fileId: f.id, fileName: f.title, mimeType: f.mimeType })));
      if (chosen === "local") detail.append(localPicker((dir, file) => pick({ kind: "local", localDir: dir, localFile: file, fileName: file })));
      if (chosen === "manual") {
        const fi = h("input", { type: "file", accept: ACCEPT, class: "input", "aria-label": "File della tesi" });
        fi.addEventListener("change", () => { const f = fi.files?.[0]; if (f) { setManualFile(f); pick({ kind: "manual", fileName: f.name }); } });
        detail.append(field("File della tesi (.docx, .md o .txt)", fi, { hint: "Il file non viene caricato da nessuna parte: l'app lo legge e conserva solo conteggi e impronte." }));
      }
    };
    paint(); showCurrent(); showDetail();
    body.append(cards, detail, current, h("p", { class: "hint", text: "L'app legge e basta: non scrive mai nel documento della tesi. Puoi anche saltare e scegliere dopo." }));
  };

  /* ---------- 3. cartella su Drive ---------- */
  const folderStep = (body: HTMLElement) => {
    if (!hasDrive) {
      body.append(h("div", { class: "notice", dataset: { kind: "info" } }, icon("plug-off"), h("span", { text: "Google Drive non è collegato in questa vista: puoi scegliere la cartella dopo, in Impostazioni. Il backup resta scaricabile sul computer." })));
      return;
    }
    const state = h("div");
    const showState = () => {
      clear(state);
      if (draft.driveFolderId) state.append(h("div", { class: "notice", dataset: { kind: "info" } }, icon("folder"), h("span", { text: `Cartella del progetto: ${draft.driveFolderName ?? "scelta"}` }), button({ label: "Togli", size: "sm", kind: "ghost", onClick: () => { draft.driveFolderId = null; draft.driveFolderName = null; showState(); } })));
    };
    const name = `Thesis Manager — ${draft.title.trim() || "Tesi"}`.slice(0, 120);
    const createBtn = button({ label: `Crea la cartella «${name}»`, icon: "plus", onClick: async () => {
      createBtn.disabled = true;
      try {
        const f = await createFolder(name);
        draft.driveFolderId = f.id; draft.driveFolderName = f.title;
        showState();
        toast("Cartella creata su Drive", "ok");
      } catch (e) { toast((e as Error).message, "crit"); }
      createBtn.disabled = false;
    } });
    body.append(
      h("p", { class: "wizard-text", text: "Qui l'app salva i backup in file nuovi, uno per sincronizzazione con modifiche. Non tocca nient'altro su Drive." }),
      h("div", { class: "wizard-split" },
        h("div", null, h("h3", { class: "eyebrow", text: "Usa una cartella esistente" }), drivePicker([MIME.folder], (f) => { draft.driveFolderId = f.id; draft.driveFolderName = f.title; showState(); }, "Nome della cartella")),
        h("div", null, h("h3", { class: "eyebrow", text: "Oppure creane una nuova" }), h("p", { class: "hint", text: "La cartella viene creata nella radice del tuo Drive solo quando premi il pulsante." }), createBtn),
      ),
      state,
    );
    showState();
  };

  render();
}

const TITLES: Record<Step, string> = { thesis: "Raccontami la tesi", source: "Da dove leggo il testo?", folder: "Cartella del progetto su Drive" };
const LEADS: Record<Step, string> = {
  thesis: "Bastano due righe: titolo, relatore e data di consegna. Il resto si aggiunge strada facendo.",
  source: "Dal testo ricavo capitoli, parole e commenti del relatore. Scegli dove sta la tesi.",
  folder: "Facoltativa. Serve per tenere un backup dei dati dell'app accanto alla tesi.",
};

/** Ricerca su Drive per nome, con risultati scelti con un clic. */
function drivePicker(mimeTypes: string[], onPick: (f: DriveFile) => void, placeholder = "Cerca per nome del file"): HTMLElement {
  const q = input("", { type: "search", placeholder });
  const results = h("ul", { class: "pick-list", "aria-live": "polite" });
  let t: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    clear(results);
    results.append(skeletonRows(2));
    try {
      const files = await searchFiles({ name: q.value.trim() || undefined, mimeTypes, pageSize: 12 });
      clear(results);
      if (!files.length) results.append(h("li", { class: "hint", text: "Nessun file trovato con questo nome." }));
      for (const f of files) {
        results.append(h("li", null, h("button", { type: "button", class: "pick-item", onclick: (e: MouseEvent) => { results.querySelectorAll(".pick-item").forEach((x) => x.removeAttribute("aria-pressed")); (e.currentTarget as HTMLElement).setAttribute("aria-pressed", "true"); onPick(f); } },
          icon(f.mimeType === MIME.folder ? "folder" : "file-text"),
          h("span", { class: "pick-title", text: f.title }),
          f.modifiedTime ? h("span", { class: "hint", text: new Date(f.modifiedTime).toLocaleDateString("it-IT") }) : null,
        )));
      }
    } catch (e) {
      clear(results);
      results.append(h("li", { class: "notice", dataset: { kind: "crit" } }, icon("alert-circle"), h("span", { text: (e as Error).message })));
    }
  };
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(run, 350); });
  void run();
  return h("div", { class: "picker" }, q, results);
}

/** Cartella del computer: percorso scritto a mano, poi elenco dei file della tesi trovati. */
function localPicker(onPick: (dir: string, file: string) => void): HTMLElement {
  const dir = input(app.data.project?.source?.localDir ?? "~/Documents", { placeholder: "Percorso della cartella, per esempio ~/Documents/Tesi" });
  const results = h("ul", { class: "pick-list", "aria-live": "polite" });
  const list = async () => {
    clear(results);
    const d = await cap("desktop");
    if (!d?.fs) { results.append(h("li", { class: "hint", text: "La cartella si legge solo nell'app desktop." })); return; }
    try {
      const entries = await d.fs.readdir(dir.value.trim());
      const files = entries.filter((e) => e.isFile && isThesisFile(e.name)).map((e) => e.name).sort();
      if (!files.length) results.append(h("li", { class: "hint", text: "Nessun file .docx, .md o .txt in questa cartella." }));
      for (const name of files) results.append(h("li", null, h("button", { type: "button", class: "pick-item", onclick: (e: MouseEvent) => { results.querySelectorAll(".pick-item").forEach((x) => x.removeAttribute("aria-pressed")); (e.currentTarget as HTMLElement).setAttribute("aria-pressed", "true"); onPick(dir.value.trim(), name); } }, icon("file-text"), h("span", { class: "pick-title", text: name }), h("span", { class: "hint mono", text: joinPath(dir.value.trim(), name).slice(-48) }))));
    } catch (e) {
      const m = (e as Error).message || "";
      results.append(h("li", { class: "notice", dataset: { kind: "crit" } }, icon("alert-circle"), h("span", { text: m.startsWith("ENOENT") ? "Cartella non trovata." : m.startsWith("EACCES") || m.startsWith("EPERM") ? "Accesso alla cartella negato: consenti l'accesso ai file nelle autorizzazioni dell'app." : "Non riesco a leggere la cartella: " + m })));
    }
  };
  dir.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void list(); } });
  return h("div", { class: "picker" }, h("div", { class: "picker-row" }, dir, button({ label: "Mostra i file", icon: "folder", onClick: () => void list() })), results);
}
