/**
 * Impostazioni: progetto, sorgente, cartella e backup, aspetto, diagnostica delle capability
 * (le prove dello spike come pannello: cosa funziona in questa vista e cosa no).
 */
import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { panel, button } from "../ui/widgets";
import { field, input, numOrNull, dayOrNull } from "../ui/form";
import { confirmDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { applyTheme, getThemePref, type ThemePref } from "../ui/theme";
import { app } from "../app/state";
import { syncStatus } from "../app/sync";
import { backupToDrive, backupDownload, readBackupFile, restoreBackup, APP_VERSION } from "../app/backup";
import { backupSummary } from "../core/backup";
import { cap, capState, ALL_CAPS, CAP_INFO } from "../runtime/caps";
import { searchFiles } from "../sources/drive";
import { SOURCE_LABEL } from "../sources/adapters";
import { ago } from "../core/format";
import type { Project } from "../data/schema";
import { readAiLog, AI_KIND_LABEL } from "../app/aiLog";
import { deleteThesisData } from "../app/reset";
import { openDialog } from "../ui/dialog";

export interface SettingsHandlers {
  onDeleted?: () => void;
  onSync: (force: boolean) => void;
  onEdit: (only: Array<"thesis" | "source" | "folder">) => void;
}

export function renderSettings(root: HTMLElement, on: SettingsHandlers): void {
  clear(root);
  const p = app.data.project;
  const save = (patch: Partial<Project>) => app.saveProject(patch).then(() => toast("Salvato", "ok", 1200)).catch((e) => toast((e as Error).message, "crit"));

  /* ----- progetto ----- */
  const ms = p?.milestones ?? [];
  const msList = h("ul", { class: "rows" }, ms.map((m) => h("li", { class: "row" },
    h("span", { class: "row-main" }, h("span", { class: "row-title", text: m.label }), h("span", { class: "row-sub num", text: new Date(m.date).toLocaleDateString("it-IT") })),
    button({ label: "Elimina tappa", icon: "trash", kind: "ghost", size: "sm", iconOnly: true, onClick: () => save({ milestones: ms.filter((x) => x.id !== m.id) }).then(rerender) }),
  )));
  const msLabel = input("", { placeholder: "Per esempio «Indice approvato»" });
  const msDate = input("", { type: "date" });
  const addMs = () => {
    const d = dayOrNull(msDate.value);
    if (!msLabel.value.trim() || !d) { toast("Scrivi il nome della tappa e scegli la data.", "warn", 2200); return; }
    void save({ milestones: [...ms, { id: Math.random().toString(36).slice(2, 10), label: msLabel.value.trim().slice(0, 80), date: d }].sort((a, b) => a.date.localeCompare(b.date)) }).then(rerender);
  };
  const project = panel({
    title: "Progetto", icon: "thesis",
    body: [
      h("div", { class: "form-grid" },
        field("Titolo della tesi", input(p?.title, { onChange: (v) => save({ title: v.trim() }) }), { span2: true }),
        field("Corso di laurea", input(p?.course, { onChange: (v) => save({ course: v.trim() }) })),
        field("Ateneo", input(p?.university, { onChange: (v) => save({ university: v.trim() }) })),
        field("Relatore", input(p?.supervisor, { onChange: (v) => save({ supervisor: v.trim() }) })),
        field("Correlatore", input(p?.cosupervisor, { onChange: (v) => save({ cosupervisor: v.trim() }) })),
        field("Inizio del lavoro", input(p?.startDate, { type: "date", onChange: (v) => save({ startDate: dayOrNull(v) }) })),
        field("Consegna", input(p?.deadline, { type: "date", onChange: (v) => save({ deadline: dayOrNull(v) }) })),
        field("Obiettivo di parole", input(p?.targetWords, { type: "number", min: "0", step: "500", onChange: (v) => save({ targetWords: numOrNull(v) }) }), { hint: "Per tutta la tesi; quello dei capitoli si imposta in Tesi." }),
      ),
      h("h3", { class: "eyebrow sub-head", text: "Tappe" }),
      ms.length ? msList : h("p", { class: "hint", text: "Tappe intermedie (indice approvato, bozza completa…): compaiono sulla linea del tempo in Home." }),
      h("div", { class: "inline-form" }, msLabel, msDate, button({ label: "Aggiungi tappa", icon: "plus", size: "sm", onClick: addMs })),
    ],
  });

  /* ----- sorgente ----- */
  const s = p?.source;
  const sy = app.data.sync;
  const source = panel({
    title: "Sorgente della tesi", icon: "sources",
    body: [
      h("dl", { class: "kv" },
        h("dt", { text: "Tipo" }), h("dd", { text: s ? SOURCE_LABEL[s.kind] : "Non scelta" }),
        h("dt", { text: "File" }), h("dd", { text: s?.fileName ?? s?.localFile ?? "—" }),
        s?.kind === "local" ? [h("dt", { text: "Cartella" }), h("dd", { class: "mono", text: s.localDir ?? "" })] : null,
        h("dt", { text: "Ultima lettura" }), h("dd", { text: sy.lastSyncAt ? `${ago(Date.now() - Date.parse(sy.lastSyncAt))}` : "mai" }),
        sy.lastError ? [h("dt", { text: "Ultimo errore" }), h("dd", { class: "text-crit", text: sy.lastError })] : null,
      ),
      h("div", { class: "btn-row" },
        button({ label: "Sincronizza ora", icon: "sync", size: "sm", onClick: () => on.onSync(false), kbd: ["S"] }),
        button({ label: "Rileggi tutto", icon: "restore", size: "sm", kind: "ghost", onClick: () => on.onSync(true), title: "Rilegge il documento anche se non risulta modificato" }),
        button({ label: s ? "Cambia sorgente" : "Scegli la sorgente", icon: "edit", size: "sm", kind: "ghost", onClick: () => on.onEdit(["source"]) }),
      ),
      h("p", { class: "hint", text: "L'app legge il documento e non lo modifica mai." }),
    ],
  });

  /* ----- cartella e backup ----- */
  const restoreInput = h("input", { type: "file", accept: ".json,application/json", class: "sr-only", id: "restore-file" });
  restoreInput.addEventListener("change", async () => {
    const f = restoreInput.files?.[0];
    restoreInput.value = "";
    if (!f) return;
    try {
      const b = readBackupFile(await f.text());
      const sum = backupSummary(b);
      const ok = await confirmDialog({
        title: "Ripristinare questo backup?",
        text: `Backup del ${new Date(sum.exportedAt).toLocaleString("it-IT")}: ${sum.chapters} capitoli, ${sum.tasks} attività. Progetto, capitoli, attività e storico attuali verranno sostituiti. Il documento della tesi non viene toccato.`,
        ok: "Ripristina", danger: true,
      });
      if (!ok) return;
      await restoreBackup(b);
      toast("Backup ripristinato", "ok");
    } catch (e) { toast((e as Error).message, "crit", 6000); }
  });
  const autoCb = h("input", { type: "checkbox", class: "check", checked: app.data.settings.autoBackup });
  autoCb.addEventListener("change", () => app.saveSettings({ autoBackup: autoCb.checked }).then(() => toast("Salvato", "ok", 1200)));
  const busy = (b: HTMLButtonElement, fn: () => Promise<unknown>) => async () => { b.disabled = true; try { await fn(); } catch (e) { toast((e as Error).message, "crit", 6000); } b.disabled = false; };
  const driveBtn = button({ label: "Backup ora su Drive", icon: "backup", size: "sm" });
  driveBtn.onclick = busy(driveBtn, async () => toast(`Backup salvato: ${await backupToDrive()}`, "ok"));
  driveBtn.disabled = !p?.driveFolderId;
  const dlBtn = button({ label: "Scarica backup", icon: "download", size: "sm", kind: "ghost" });
  dlBtn.onclick = busy(dlBtn, async () => { if (await backupDownload()) toast("Backup scaricato", "ok"); });
  const backup = panel({
    title: "Cartella su Drive e backup", icon: "backup",
    body: [
      h("dl", { class: "kv" },
        h("dt", { text: "Cartella" }), h("dd", { text: p?.driveFolderName ?? "Non scelta" }),
        h("dt", { text: "Ultimo backup" }), h("dd", { text: sy.lastBackupAt ? `${ago(Date.now() - Date.parse(sy.lastBackupAt))} · ${sy.lastBackupName ?? ""}` : "mai" }),
      ),
      h("label", { class: "check-line" }, autoCb, "Backup automatico su Drive dopo ogni sincronizzazione con modifiche"),
      h("div", { class: "btn-row" },
        driveBtn, dlBtn,
        h("label", { class: "btn btn-ghost btn-sm", for: "restore-file", tabindex: "0", onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); restoreInput.click(); } } }, icon("restore"), "Ripristina da file"),
        restoreInput,
        button({ label: p?.driveFolderId ? "Cambia cartella" : "Scegli la cartella", icon: "folder", size: "sm", kind: "ghost", onClick: () => on.onEdit(["folder"]) }),
      ),
      h("p", { class: "hint", text: "Ogni backup è un file JSON nuovo: l'app non sovrascrive né cancella file su Drive." }),
    ],
  });

  /* ----- aspetto ----- */
  const themes: Array<[ThemePref, string, string]> = [["system", "Sistema", "monitor"], ["light", "Chiaro", "sun"], ["dark", "Scuro", "moon"]];
  const seg = h("div", { class: "segmented", role: "group", "aria-label": "Tema" }, themes.map(([v, l, ic]) => h("button", { type: "button", "aria-pressed": String(getThemePref() === v), onclick: () => { applyTheme(v); rerender(); } }, icon(ic), l)));
  const look = panel({ title: "Aspetto", icon: "sun", body: h("div", { class: "btn-row" }, seg, h("span", { class: "hint", text: "Ctrl+J alterna chiaro e scuro." })) });

  const diag = h("div");
  root.append(h("div", { class: "settings-grid" }, h("div", { class: "stack" }, project, look, aiLogPanel()), h("div", { class: "stack" }, source, backup, diag, dangerPanel(on))));
  void renderDiagnostics(diag);

  function rerender() { renderSettings(root, on); }
}

async function renderDiagnostics(host: HTMLElement): Promise<void> {
  const rows = h("ul", { class: "rows diag" });
  const line = (ic: string, label: string, state: "ok" | "warn" | "off" | "pending", text: string, extra?: Node | null) =>
    h("li", { class: "row" }, h("span", { class: `diag-dot diag-${state}`, "aria-hidden": "true" }), h("span", { class: "row-main" }, h("span", { class: "row-title" }, icon(ic), label), h("span", { class: "row-sub", text })), extra ?? null);
  const paint = async () => {
    clear(rows);
    await Promise.all(ALL_CAPS.map((c) => cap(c)));
    for (const c of ALL_CAPS) {
      const st = capState(c);
      const info = CAP_INFO[c];
      let text = st === "ready" ? "Disponibile" : st === "pending" ? "In attesa…" : `Non disponibile. ${info.needed}`;
      if (c === "db" && st === "ready") text = app.data.persistent ? "Disponibile: i dati sono salvati nella tua area privata." : "Disponibile, ma senza identità: i dati restano solo per questa sessione.";
      let extra: Node | null = null;
      if (c === "desktop") {
        const d = await cap("desktop");
        if (d?.fs) text = "App desktop: accesso ai file del computer possibile.";
        else {
          const inst = await d?.install?.state().catch(() => "unavailable" as const);
          text = inst === "installed" ? "Installata: aprila dall'app desktop per usare la cartella sul computer." : inst === "available" ? "Puoi installare Thesis Manager come app desktop." : "Installazione non disponibile in questa vista.";
          if (inst === "available") extra = button({ label: "Installa", icon: "download", size: "sm", onClick: () => d!.install.request().catch(() => undefined) });
        }
        rows.append(line(info.icon, info.label, d?.fs ? "ok" : "off", text, extra));
        continue;
      }
      rows.append(line(info.icon, info.label, st === "ready" ? "ok" : st === "pending" ? "pending" : "off", text, extra));
    }
    // prove attive, solo su richiesta
    const driveOut = h("span", { class: "row-sub", text: "Prova una ricerca minima su Drive." });
    const driveBtn = button({ label: "Prova", size: "sm", onClick: async () => {
      driveOut.textContent = "Provo…";
      const t0 = performance.now();
      try { await searchFiles({ pageSize: 1 }); driveOut.textContent = `Risponde in ${Math.round(performance.now() - t0)} ms.`; }
      catch (e) { driveOut.textContent = (e as Error).message; }
    } });
    rows.append(h("li", { class: "row" }, h("span", { class: "diag-dot diag-pending", "aria-hidden": "true" }), h("span", { class: "row-main" }, h("span", { class: "row-title" }, icon("cloud"), "Google Drive"), driveOut), driveBtn));
    const sampleOut = h("span", { class: "row-sub", text: "Controlla i limiti di Claude in questa vista (non consuma uso)." });
    const sampleBtn = button({ label: "Prova", size: "sm", onClick: async () => {
      const s = await cap("sample");
      if (!s) { sampleOut.textContent = "Claude non è disponibile in questa vista."; return; }
      try { const l = await s.limits(); sampleOut.textContent = `Disponibile. Testo massimo ${Math.round(l.maxPromptBytes / 1024)} KB per richiesta.`; }
      catch (e) { sampleOut.textContent = String((e as { message?: string }).message ?? e); }
    } });
    rows.append(h("li", { class: "row" }, h("span", { class: "diag-dot diag-pending", "aria-hidden": "true" }), h("span", { class: "row-main" }, h("span", { class: "row-title" }, icon("chat"), "Claude"), sampleOut), sampleBtn));
  };
  const note = syncStatus.note;
  host.append(panel({
    title: "Diagnostica", icon: "pulse",
    actions: [button({ label: "Aggiorna", icon: "sync", size: "sm", kind: "ghost", iconOnly: true, onClick: () => void paint() })],
    body: [
      rows,
      h("div", { class: "pad" },
        h("p", { class: "hint", text: `Versione ${APP_VERSION}. Le sezioni che dipendono da una funzione mancante lo dicono; il resto continua a funzionare.` }),
        h("p", { class: "hint" }, "Nuove versioni e istruzioni per aggiornare: ", h("a", { href: "https://raccasamuele.it/tesi/", target: "_blank", rel: "noopener", text: "raccasamuele.it/tesi" }), ". Per aggiornare allega il nuovo file a Claude e chiedi di aggiornare il tuo Thesis Manager allo stesso indirizzo: i dati restano."),
        syncStatus.lastStats ? h("p", { class: "hint", text: `Ultima lettura: ${syncStatus.lastStats.chapters} capitoli, ${syncStatus.lastStats.words} parole, ${syncStatus.lastStats.comments} commenti riconosciuti.` }) : null,
        note ? h("details", { class: "diag-note" }, h("summary", { text: "Estratto dei commenti letti dal Google Doc" }), h("pre", { class: "mono", text: note })) : null,
      ),
    ],
    flush: true,
  }));
  await paint();
}

/** Registro d'uso dell'IA (PLAN §2.5): utile per rispettare le regole dell'ateneo e del relatore. */
function aiLogPanel(): HTMLElement {
  const body = h("div", { class: "pad stack-sm" }, h("p", { class: "hint", text: "Carico…" }));
  void readAiLog(3).then((entries) => {
    clear(body);
    body.append(h("p", { class: "hint", text: "Ogni volta che Claude produce un testo per te l'app lo annota qui: data, tipo e quantità. Il testo della tesi non viene mai scritto da Claude." }));
    if (!entries.length) { body.append(h("p", { class: "empty-text", text: "Nessun uso negli ultimi tre mesi." })); return; }
    const counts = new Map<string, number>();
    for (const e of entries) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
    body.append(h("dl", { class: "kv" }, [...counts].flatMap(([k, n]) => [h("dt", { text: AI_KIND_LABEL[k as keyof typeof AI_KIND_LABEL] ?? k }), h("dd", { class: "num", text: String(n) })])));
    body.append(h("ul", { class: "ai-log" }, entries.slice(0, 12).map((e) => h("li", null, h("span", { class: "num hint", text: new Date(e.at).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) }), h("span", { text: `${AI_KIND_LABEL[e.kind] ?? e.kind}: ${e.what}` })))));
    body.append(h("div", { class: "btn-row" }, button({ label: "Copia il registro", icon: "copy", size: "sm", kind: "ghost", onClick: async () => {
      const text = entries.map((e) => `${e.at}\t${AI_KIND_LABEL[e.kind] ?? e.kind}\t${e.what}\t${e.inChars} caratteri inviati\t${e.outChars} ricevuti`).join("\n");
      try { await navigator.clipboard.writeText(text); toast("Registro copiato", "ok", 1500); } catch { toast("Copia non consentita in questa vista", "warn"); }
    } })));
  }).catch(() => { clear(body); body.append(h("p", { class: "hint", text: "Registro non disponibile in questa vista." })); });
  return panel({ title: "Uso dell'IA", icon: "chat", body });
}

/** Elimina la tesi dall'app (solo i dati nel database, mai i file su Drive o sul computer). */
function dangerPanel(on: SettingsHandlers): HTMLElement {
  const open = () => {
    const p = app.data.project;
    const word = (p?.title?.trim() || "ELIMINA").slice(0, 80);
    const typed = input("", { placeholder: word });
    const status = h("p", { class: "hint", "aria-live": "polite" });
    const counts = [
      [app.data.chapters.length, "capitoli"], [app.data.tasks.length, "attività"], [app.data.sources.length, "fonti con schede e testo"], [app.data.materials.length, "grafici e tabelle collegati"],
    ].filter(([n]) => n).map(([n, l]) => `${n} ${l}`).join(", ");
    const del = button({ label: "Elimina la tesi", icon: "trash", kind: "primary" });
    del.classList.add("btn-danger");
    del.disabled = true;
    typed.addEventListener("input", () => { del.disabled = typed.value.trim() !== word; });
    del.onclick = async () => {
      del.disabled = true;
      dlg.close();
      toast("Elimino la tesi…", "info", 3000);
      try {
        const n = await deleteThesisData();
        toast(`Tesi eliminata dall'app (${n} documenti). I file su Drive sono rimasti dove sono.`, "ok", 6000);
        on.onDeleted?.();
      } catch (e) { toast((e as Error).message, "crit", 7000); }
    };
    const dlBtn = button({ label: "Scarica prima un backup", icon: "download", size: "sm", onClick: async () => { try { if (await backupDownload()) toast("Backup scaricato", "ok"); } catch (e) { toast((e as Error).message, "crit"); } } });
    const dlg = openDialog({
      title: "Eliminare la tesi dall'app?",
      body: h("div", { class: "stack-sm" },
        h("p", { text: `Si cancellano dal database dell'app tutti i dati di «${p?.title || "questa tesi"}»${counts ? `: ${counts}` : ""}, oltre a storico, note, impostazioni e registro dell'IA. L'operazione non si può annullare, se non ripristinando un backup.` }),
        h("div", { class: "notice", dataset: { kind: "info" } }, icon("lock"), h("span", { text: "Il documento della tesi, i PDF delle fonti, i fogli e i backup su Drive o sul computer NON vengono toccati." })),
        h("div", { class: "btn-row" }, dlBtn),
        field(`Per confermare scrivi: ${word}`, typed),
        status,
      ),
      foot: [button({ label: "Annulla", kind: "ghost", onClick: () => dlg.close() }), del],
    });
  };
  return panel({
    title: "Elimina la tesi", icon: "trash", cls: "danger-zone",
    body: h("div", { class: "pad stack-sm" },
      h("p", { class: "hint", text: "Cancella dall'app capitoli, attività, fonti, materiali, storico e impostazioni di questa tesi, per ricominciare da capo o iniziarne un'altra. I file su Drive e sul computer restano." }),
      h("div", { class: "btn-row" }, button({ label: "Elimina la tesi…", icon: "trash", size: "sm", onClick: open })),
    ),
  });
}
