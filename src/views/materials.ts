/**
 * Grafici e tabelle collegati ai capitoli: anteprima, stato rispetto alla tesi, avviso quando il
 * file cambia. L'app legge questi file e non li modifica mai.
 */
import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { panel, button, skeletonRows } from "../ui/widgets";
import { field, input, select, textarea } from "../ui/form";
import { openDialog, confirmDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import { readMaterial, materialImageUrl } from "../app/materials";
import { cap } from "../runtime/caps";
import { searchFiles, MIME } from "../sources/drive";
import { joinPath } from "../sources/adapters";
import { materialState, MATERIAL_STATE_LABEL, kindOf, isMaterialFile, type Material, type MaterialRole, type MaterialKind } from "../core/materials";
import { ago } from "../core/format";
import { SCHEMA_VERSION, nowIso } from "../data/schema";
import type { Doc } from "../data/store";
import type { DriveFile } from "../runtime/mcpResult";

const KIND_ICON: Record<MaterialKind, string> = { sheet: "table", xlsx: "table", csv: "table", image: "image", other: "file-text" };
const KIND_LABEL: Record<MaterialKind, string> = { sheet: "Foglio Google", xlsx: "Excel", csv: "CSV", image: "Immagine", other: "File" };
const ROLES: Array<[MaterialRole, string]> = [["tabella", "Tabella"], ["grafico", "Grafico"], ["dati", "Dati di calcolo"]];
const DRIVE_MIMES = [MIME_SHEET(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "text/csv", "image/png", "image/jpeg", "image/svg+xml"];
function MIME_SHEET() { return "application/vnd.google-apps.spreadsheet"; }

export function materialLink(m: Material): string | null {
  if (!m.source.fileId) return null;
  const id = encodeURIComponent(m.source.fileId);
  return m.kind === "sheet" ? `https://docs.google.com/spreadsheets/d/${id}/edit` : `https://drive.google.com/file/d/${id}/view`;
}

function stateTag(m: Material): HTMLElement {
  const st = materialState(m);
  return h("span", { class: `mat-state mat-${st}` }, h("i", { "aria-hidden": "true" }), MATERIAL_STATE_LABEL[st]);
}

/** Pannello «Grafici e tabelle» nella pagina del capitolo. */
export function materialsPanel(chapterId: string): HTMLElement {
  const list = app.data.materials.filter((m) => m.data.chapterId === chapterId);
  const stale = list.filter((m) => materialState(m.data) === "stale").length;
  const body = list.length
    ? h("ul", { class: "rows mat-list" }, list.map((m) => materialRow(m)))
    : h("p", { class: "empty-text pad", text: "Collega i fogli di calcolo, i CSV o le immagini dei grafici che finiscono in questo capitolo: se cambiano, l'app ti avvisa che la versione nella tesi va aggiornata." });
  return panel({
    title: "Grafici e tabelle", icon: "chart", count: list.length ? (stale ? `${stale} da aggiornare` : list.length) : undefined,
    actions: [button({ label: "Collega un file", icon: "plus", size: "sm", kind: "ghost", onClick: () => openMaterialDialog(null, { chapterId }) })],
    body, flush: true, cls: stale ? "has-stale" : undefined,
  });
}

function materialRow(doc: Doc<Material>): HTMLElement {
  const m = doc.data;
  const st = materialState(m);
  const preview = h("div", { class: "mat-preview", hidden: true });
  let open = false;
  const toggle = button({ label: "Anteprima", icon: "chevron-right", size: "sm", kind: "ghost", onClick: () => { open = !open; preview.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); toggle.querySelector(".icon")?.replaceWith(icon(open ? "chevron-down" : "chevron-right")); if (open && !preview.childElementCount) fillPreview(preview, m); } });
  toggle.setAttribute("aria-expanded", "false");
  const link = materialLink(m);
  const markBtn = st === "stale" || st === "unknown" ? button({ label: "Fatto: aggiornato nella tesi", icon: "check", size: "sm", onClick: () => app.saveMaterial(doc.id, { ...m, inThesisAt: m.modifiedTime ?? nowIso() }).then(() => toast("Segnato come aggiornato", "ok", 1500)) }) : null;
  return h("li", { class: "mat-row" },
    h("div", { class: "mat-main" },
      h("span", { class: "mat-icon" }, icon(KIND_ICON[m.kind])),
      h("div", { class: "row-main" },
        h("span", { class: "row-title", text: m.title }),
        h("span", { class: "row-sub" }, stateTag(m), h("span", { text: `${ROLES.find((r) => r[0] === m.role)?.[1] ?? ""} · ${KIND_LABEL[m.kind]}` }), m.modifiedTime ? h("span", { class: "num", text: `modificato ${ago(Date.now() - Date.parse(m.modifiedTime))}` }) : null),
        m.error ? h("span", { class: "row-sub text-crit", text: m.error }) : null,
        m.note ? h("span", { class: "row-sub", text: m.note }) : null,
      ),
    ),
    h("div", { class: "mat-actions" },
      markBtn,
      m.kind !== "other" ? toggle : null,
      link ? h("a", { class: "btn btn-ghost btn-sm btn-icon", href: link, target: "_blank", rel: "noopener noreferrer", title: "Apri il file", "aria-label": `Apri ${m.title}` }, icon("arrow-up-right")) : null,
      button({ label: "Modifica", icon: "edit", size: "sm", kind: "ghost", iconOnly: true, onClick: () => openMaterialDialog(doc) }),
    ),
    preview,
  );
}

async function fillPreview(host: HTMLElement, m: Material) {
  clear(host);
  if (m.kind === "image") {
    host.append(skeletonRows(1));
    try {
      const url = await materialImageUrl(m);
      clear(host);
      host.append(h("img", { src: url, alt: m.title, class: "mat-img" }));
    } catch (e) { clear(host); host.append(h("p", { class: "hint", text: (e as Error).message })); }
    return;
  }
  const p = m.preview;
  if (!p || !p.rows.length) { host.append(h("p", { class: "hint", text: "Anteprima non disponibile: premi «Controlla ora» in Modifica." })); return; }
  host.append(
    h("div", { class: "table-scroll" }, h("table", { class: "mat-table" }, h("tbody", null, p.rows.map((r, i) => h("tr", null, r.map((c) => h(i === 0 ? "th" : "td", { text: c }))))))),
    h("p", { class: "hint", text: `${p.sheet ? p.sheet + " · " : ""}${Math.min(p.rows.length, p.totalRows)} di ${p.totalRows} righe, ${Math.min(p.rows[0]?.length ?? 0, p.totalCols)} di ${p.totalCols} colonne` }),
  );
}

/** Dialogo per collegare un file nuovo o modificare un collegamento. */
export function openMaterialDialog(doc: Doc<Material> | null, preset: { chapterId?: string | null } = {}): void {
  const cur: Material = doc ? { ...doc.data } : {
    schemaVersion: SCHEMA_VERSION, title: "", kind: "other", role: "tabella", chapterId: preset.chapterId ?? null, source: { fileName: "" }, note: "",
    modifiedTime: null, inThesisAt: null, preview: null, checkedAt: null, error: null, createdAt: nowIso(),
  };
  const title = input(cur.title, { placeholder: "Per esempio «Tabella 4.2 — profili di carico»" });
  const role = select<MaterialRole>(cur.role, ROLES);
  const live = app.data.chapters.filter((c) => !c.data.missing);
  const chapter = select(cur.chapterId ?? "", [["", "Nessun capitolo"], ...live.map((c, i) => [c.id, `${i + 1} · ${c.data.title}`] as [string, string])]);
  const note = textarea(cur.note, { rows: 2, placeholder: "Dove compare nella tesi, come si aggiorna…" });
  const already = h("input", { type: "checkbox", class: "check", checked: true });
  const chosen = h("div", { class: "mat-chosen" });
  const showChosen = () => { clear(chosen); if (cur.source.fileName) chosen.append(h("div", { class: "notice", dataset: { kind: "info" } }, icon(KIND_ICON[cur.kind]), h("span", { text: `${KIND_LABEL[cur.kind]}: ${cur.source.fileName}` }))); };
  const pick = (src: Material["source"]) => {
    cur.source = src;
    cur.kind = kindOf(src.mimeType, src.fileName);
    if (!title.value.trim()) title.value = src.fileName.replace(/\.[a-z0-9]+$/i, "");
    if (cur.kind === "image") role.value = "grafico";
    showChosen();
  };
  const pickers = h("div", { class: "picker" });
  if (!doc) {
    const seg = h("div", { class: "segmented", role: "group", "aria-label": "Dove sta il file" });
    const area = h("div");
    const show = async (where: "drive" | "local") => {
      seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.w === where)));
      clear(area);
      area.append(where === "drive" ? drivePicker(pick) : await localPicker(pick));
    };
    seg.append(h("button", { type: "button", dataset: { w: "drive" }, onclick: () => show("drive") }, icon("cloud"), "Google Drive"), h("button", { type: "button", dataset: { w: "local" }, onclick: () => show("local") }, icon("folder"), "Computer"));
    pickers.append(seg, area);
    void show("drive");
  }
  showChosen();
  const save = async () => {
    if (!cur.source.fileName) { toast("Scegli prima il file.", "warn", 2000); return; }
    const next: Material = { ...cur, title: (title.value.trim() || cur.source.fileName).slice(0, 160), role: role.value as MaterialRole, chapterId: chapter.value || null, note: note.value.slice(0, 1000) };
    dlg.close();
    try {
      const read = doc ? next : await readMaterial(next);
      if (!doc) read.inThesisAt = already.checked ? read.modifiedTime : null;
      await app.saveMaterial(doc?.id ?? null, read);
      toast(read.error ? `Collegato, ma non riesco a leggerlo: ${read.error}` : doc ? "Salvato" : "File collegato", read.error ? "warn" : "ok");
    } catch (e) { toast((e as Error).message, "crit"); }
  };
  const foot: Node[] = [];
  if (doc) {
    foot.push(button({ label: "Scollega", icon: "trash", kind: "ghost", onClick: async () => { dlg.close(); if (await confirmDialog({ title: "Scollegare il file?", text: `«${cur.title}» non sarà più seguito dall'app. Il file resta dov'è.`, ok: "Scollega", danger: true })) await app.deleteMaterial(doc.id); } }));
    foot.push(button({ label: "Controlla ora", icon: "sync", kind: "ghost", onClick: async () => { dlg.close(); const r = await readMaterial(doc.data); await app.saveMaterial(doc.id, r); toast(r.error ? r.error : "Controllato", r.error ? "warn" : "ok"); } }));
    foot.push(h("span", { class: "spacer" }));
  }
  foot.push(button({ label: "Annulla", kind: "ghost", onClick: () => dlg.close() }), button({ label: doc ? "Salva" : "Collega", kind: "primary", onClick: () => void save() }));
  const dlg = openDialog({
    title: doc ? "Grafico o tabella" : "Collega un grafico o una tabella",
    wide: true,
    body: h("div", { class: "stack" },
      doc ? null : pickers, chosen,
      h("div", { class: "form-grid" },
        field("Nome", title, { span2: true }), field("Che cos'è", role), field("Capitolo", chapter),
        field("Note", note, { span2: true }),
      ),
      doc ? null : h("label", { class: "check-line" }, already, "La versione attuale è già nella tesi"),
      h("p", { class: "hint", text: "L'app legge il file e ne controlla la data di modifica a ogni sincronizzazione. Non lo modifica mai." }),
    ),
    foot,
  });
}

function drivePicker(onPick: (s: Material["source"]) => void): HTMLElement {
  const q = input("", { type: "search", placeholder: "Cerca fogli, CSV o immagini per nome" });
  const results = h("ul", { class: "pick-list", "aria-live": "polite" });
  let t: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    clear(results);
    results.append(skeletonRows(2));
    try {
      const files: DriveFile[] = await searchFiles({ name: q.value.trim() || undefined, mimeTypes: DRIVE_MIMES, pageSize: 15 });
      clear(results);
      if (!files.length) results.append(h("li", { class: "hint", text: "Nessun file trovato." }));
      for (const f of files) {
        const k = kindOf(f.mimeType, f.title);
        results.append(h("li", null, h("button", { type: "button", class: "pick-item", onclick: (e: MouseEvent) => { results.querySelectorAll(".pick-item").forEach((x) => x.removeAttribute("aria-pressed")); (e.currentTarget as HTMLElement).setAttribute("aria-pressed", "true"); onPick({ fileId: f.id, fileName: f.title, mimeType: f.mimeType }); } },
          icon(KIND_ICON[k]), h("span", { class: "pick-title", text: f.title }), h("span", { class: "hint", text: KIND_LABEL[k] }))));
      }
    } catch (e) { clear(results); results.append(h("li", { class: "notice", dataset: { kind: "crit" } }, icon("alert-circle"), h("span", { text: (e as Error).message }))); }
  };
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(run, 350); });
  void run();
  void MIME;
  return h("div", { class: "picker" }, q, results);
}

async function localPicker(onPick: (s: Material["source"]) => void): Promise<HTMLElement> {
  const d = await cap("desktop");
  if (!d?.fs) return h("div", { class: "notice", dataset: { kind: "info" } }, icon("monitor"), h("span", { text: "I file del computer si collegano solo dall'app desktop di Thesis Manager." }));
  const dir = input(app.data.project?.source?.localDir ?? "~/Documents", { placeholder: "Cartella, per esempio ~/Documents/Tesi/risultati" });
  const results = h("ul", { class: "pick-list" });
  const list = async () => {
    clear(results);
    try {
      const entries = await d.fs.readdir(dir.value.trim());
      const files = entries.filter((e) => e.isFile && isMaterialFile(e.name)).map((e) => e.name).sort();
      if (!files.length) results.append(h("li", { class: "hint", text: "Nessun foglio, CSV o immagine in questa cartella." }));
      for (const name of files) results.append(h("li", null, h("button", { type: "button", class: "pick-item", onclick: (e: MouseEvent) => { results.querySelectorAll(".pick-item").forEach((x) => x.removeAttribute("aria-pressed")); (e.currentTarget as HTMLElement).setAttribute("aria-pressed", "true"); onPick({ localPath: joinPath(dir.value.trim(), name), fileName: name }); } }, icon(KIND_ICON[kindOf(undefined, name)]), h("span", { class: "pick-title", text: name }))));
    } catch (e) { results.append(h("li", { class: "hint", text: (e as Error).message.startsWith("ENOENT") ? "Cartella non trovata." : (e as Error).message })); }
  };
  dir.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void list(); } });
  return h("div", { class: "picker" }, h("div", { class: "picker-row" }, dir, button({ label: "Mostra i file", icon: "folder", onClick: () => void list() })), results);
}
