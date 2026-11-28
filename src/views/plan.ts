/**
 * Piano: attività con priorità, stima, scadenza, stato e capitolo; vista a lista e kanban.
 * Kanban: trascina le schede, oppure con la tastiera Alt+← / Alt+→ sulla scheda.
 */
import { h, clear } from "../ui/dom";
import { icon } from "../icons";
import { panel, empty, button, prio, chip, dueTag } from "../ui/widgets";
import { field, input, select, textarea, numOrNull, dayOrNull } from "../ui/form";
import { openDialog, confirmDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import { newTask, type Task, type TaskStatus, type Priority } from "../data/schema";
import { fmtMinutes, parseDay, daysBetween, fmtDayShort } from "../core/format";
import type { Doc } from "../data/store";

export const TASK_STATUS: Record<TaskStatus, string> = { todo: "Da fare", doing: "In corso", waiting: "In attesa", done: "Fatta" };
const ORDER: TaskStatus[] = ["todo", "doing", "waiting", "done"];
const PRIO: Array<[string, string]> = [["0", "Nessuna"], ["1", "Bassa"], ["2", "Media"], ["3", "Alta"]];

type ViewMode = "list" | "kanban";
const pref = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const savePref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* facoltativo */ } };

export function dueInfo(due: string | null, today = new Date()): { text: string; tone: "crit" | "warn" | "soon" | "idle" } | null {
  if (!due) return null;
  const n = daysBetween(today, parseDay(due));
  if (n < 0) return { text: n === -1 ? "Ieri" : `${-n} giorni fa`, tone: "crit" };
  if (n === 0) return { text: "Oggi", tone: "warn" };
  if (n === 1) return { text: "Domani", tone: "soon" };
  return { text: fmtDayShort(parseDay(due)), tone: "idle" };
}

export function chapterLabel(id: string | null): string | undefined {
  if (!id) return undefined;
  const live = app.data.chapters.filter((c) => !c.data.missing);
  const c = app.data.chapters.find((x) => x.id === id);
  if (!c) return undefined;
  const i = live.indexOf(c);
  return `${i >= 0 ? i + 1 : "–"} · ${c.data.title}`;
}

export function renderPlan(root: HTMLElement): void {
  clear(root);
  let mode = pref("tm.plan.view", "list") as ViewMode;
  let showDone = pref("tm.plan.done", "0") === "1";
  let chapterFilter = "";

  const toolbar = h("div", { class: "toolbar" });
  const body = h("div");
  const paint = () => {
    clear(toolbar);
    const seg = h("div", { class: "segmented", role: "group", "aria-label": "Vista" },
      ([["list", "Lista", "list"], ["kanban", "Kanban", "kanban"]] as const).map(([m, l, ic]) => h("button", { type: "button", "aria-pressed": String(mode === m), onclick: () => { mode = m; savePref("tm.plan.view", m); paint(); } }, icon(ic), l)));
    const chSel = select(chapterFilter, [["", "Tutti i capitoli"], ...app.data.chapters.filter((c) => !c.data.missing).map((c) => [c.id, chapterLabel(c.id) ?? c.data.title] as [string, string])], (v) => { chapterFilter = v; paint(); });
    chSel.setAttribute("aria-label", "Filtra per capitolo");
    const doneCb = h("input", { type: "checkbox", class: "check", checked: showDone });
    doneCb.addEventListener("change", () => { showDone = doneCb.checked; savePref("tm.plan.done", showDone ? "1" : "0"); paint(); });
    toolbar.append(seg, chSel, mode === "list" ? h("label", { class: "check-line" }, doneCb, "Mostra le completate") : h("span"), h("span", { class: "spacer" }), button({ label: "Nuova attività", icon: "plus", kind: "primary", size: "sm", kbd: ["N"], onClick: () => openTask(null) }));

    clear(body);
    const tasks = app.data.tasks.filter((t) => !chapterFilter || t.data.chapterId === chapterFilter);
    if (!app.data.tasks.length) {
      body.append(h("section", { class: "panel" }, empty({ icon: "plan", title: "Nessuna attività", text: "Spezza il lavoro in passi concreti: «Rispondere ai commenti sul §2.3», «Tabella dei profili di carico». Con scadenza e stima, la Home ti dice cosa fare oggi.", action: button({ label: "Nuova attività", icon: "plus", kind: "primary", size: "sm", onClick: () => openTask(null) }) })));
      return;
    }
    body.append(mode === "list" ? listView(tasks, showDone) : kanbanView(tasks));
  };
  paint();
  root.append(toolbar, body);
}

function sortTasks(a: Doc<Task>, b: Doc<Task>): number {
  const da = a.data.due ?? "9999", db = b.data.due ?? "9999";
  return da.localeCompare(db) || b.data.priority - a.data.priority || a.data.order - b.data.order;
}

function taskRow(t: Doc<Task>): HTMLElement {
  const d = t.data;
  const due = d.status !== "done" ? dueInfo(d.due) : null;
  const cb = h("input", { type: "checkbox", class: "check", checked: d.status === "done", "aria-label": `Completa: ${d.title}` });
  cb.addEventListener("change", () => setStatus(t, cb.checked ? "done" : "todo"));
  return h("li", { class: "row task-row" },
    cb,
    h("button", { type: "button", class: "row-main row-button", onclick: () => openTask(t) },
      h("span", { class: "row-title" + (d.status === "done" ? " is-done" : ""), text: d.title }),
      h("span", { class: "row-sub" }, d.chapterId && chapterLabel(d.chapterId) ? chip(chapterLabel(d.chapterId)!, "thesis") : null, d.estimateMin ? h("span", { class: "num", text: fmtMinutes(d.estimateMin) }) : null, d.status === "waiting" ? h("span", { class: "hint", text: "In attesa" }) : d.status === "doing" ? h("span", { class: "hint", text: "In corso" }) : null),
    ),
    h("span", { class: "row-meta" }, due ? dueTag(due.text, due.tone) : null, prio(d.priority)),
  );
}

function listView(tasks: Array<Doc<Task>>, showDone: boolean): HTMLElement {
  const wrap = h("div", { class: "stack" });
  for (const s of ORDER) {
    if (s === "done" && !showDone) continue;
    const list = tasks.filter((t) => t.data.status === s).sort(s === "done" ? (a, b) => (b.data.doneAt ?? "").localeCompare(a.data.doneAt ?? "") : sortTasks);
    if (!list.length && s !== "todo") continue;
    const mins = list.reduce((a, t) => a + (t.data.estimateMin ?? 0), 0);
    wrap.append(panel({
      title: TASK_STATUS[s], count: list.length, icon: s === "done" ? "check-circle" : s === "doing" ? "circle-half" : s === "waiting" ? "clock" : "circle",
      actions: mins && s !== "done" ? [h("span", { class: "hint num", text: `≈ ${fmtMinutes(mins)}` })] : [],
      body: list.length ? h("ul", { class: "rows" }, list.map(taskRow)) : h("p", { class: "empty-text pad", text: "Niente da fare qui." }),
      flush: true,
    }));
  }
  return wrap;
}

function kanbanView(tasks: Array<Doc<Task>>): HTMLElement {
  const board = h("div", { class: "kanban" });
  for (const s of ORDER) {
    const list = tasks.filter((t) => t.data.status === s).sort(s === "done" ? (a, b) => (b.data.doneAt ?? "").localeCompare(a.data.doneAt ?? "") : sortTasks).slice(0, s === "done" ? 20 : 200);
    const col = h("section", { class: "kb-col", "aria-label": TASK_STATUS[s], dataset: { status: s } },
      h("header", { class: "kb-head" }, h("span", { class: "kb-title", text: TASK_STATUS[s] }), h("span", { class: "count num", text: String(tasks.filter((t) => t.data.status === s).length) })),
      h("ul", { class: "kb-list" }, list.map((t) => card(t))),
      s === "todo" ? button({ label: "Aggiungi", icon: "plus", kind: "ghost", size: "sm", onClick: () => openTask(null) }) : null,
    );
    col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("drop"); });
    col.addEventListener("dragleave", () => col.classList.remove("drop"));
    col.addEventListener("drop", (e) => {
      e.preventDefault(); col.classList.remove("drop");
      const id = e.dataTransfer?.getData("text/plain");
      const t = app.data.tasks.find((x) => x.id === id);
      if (t && t.data.status !== s) setStatus(t, s);
    });
    board.append(col);
  }
  return board;
}

function card(t: Doc<Task>): HTMLElement {
  const d = t.data;
  const due = d.status !== "done" ? dueInfo(d.due) : null;
  const el = h("li", {
    class: "kb-card", tabindex: "0", draggable: "true", "aria-label": `${d.title}. ${TASK_STATUS[d.status]}. Invio per modificare, Alt e frecce per spostare.`,
    onclick: () => openTask(t),
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === "Enter") { e.preventDefault(); openTask(t); }
      if (e.altKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        e.preventDefault();
        const i = ORDER.indexOf(d.status) + (e.key === "ArrowRight" ? 1 : -1);
        if (i >= 0 && i < ORDER.length) { setStatus(t, ORDER[i]); requestAnimationFrame(() => (document.querySelector(`[data-task="${CSS.escape(t.id)}"]`) as HTMLElement | null)?.focus()); }
      }
    },
    dataset: { task: t.id },
  },
    h("span", { class: "kb-card-title" + (d.status === "done" ? " is-done" : ""), text: d.title }),
    h("span", { class: "kb-card-meta" }, prio(d.priority), d.estimateMin ? h("span", { class: "hint num", text: fmtMinutes(d.estimateMin) }) : null, h("span", { class: "spacer" }), due ? dueTag(due.text, due.tone) : null),
    d.chapterId && chapterLabel(d.chapterId) ? chip(chapterLabel(d.chapterId)!, "thesis") : null,
  );
  el.addEventListener("dragstart", (e) => { e.dataTransfer?.setData("text/plain", t.id); el.classList.add("dragging"); });
  el.addEventListener("dragend", () => el.classList.remove("dragging"));
  return el;
}

function setStatus(t: Doc<Task>, s: TaskStatus) {
  const next: Task = { ...t.data, status: s, doneAt: s === "done" ? new Date().toISOString() : null };
  app.saveTask(t.id, next).then(() => toast(s === "done" ? "Attività completata" : `Spostata in «${TASK_STATUS[s]}»`, "ok", 1600)).catch((e) => toast((e as Error).message, "crit"));
}

/** Dialogo per creare o modificare un'attività. */
export function openTask(t: Doc<Task> | null, preset: Partial<Task> = {}): void {
  const d: Task = t ? { ...t.data } : newTask(preset);
  const title = input(d.title, { placeholder: "Che cosa c'è da fare?" });
  title.setAttribute("autofocus", "");
  const status = select<TaskStatus>(d.status, ORDER.map((s) => [s, TASK_STATUS[s]]));
  const pr = select(String(d.priority), PRIO);
  const est = input(d.estimateMin, { type: "number", min: "0", step: "15", placeholder: "Minuti" });
  const due = input(d.due, { type: "date" });
  const ch = select(d.chapterId ?? "", [["", "Nessun capitolo"], ...app.data.chapters.filter((c) => !c.data.missing).map((c) => [c.id, chapterLabel(c.id) ?? c.data.title] as [string, string])]);
  const notes = textarea(d.notes, { rows: 3, placeholder: "Dettagli, link, cosa ti serve…" });
  const submit = () => {
    if (!title.value.trim()) { title.focus(); toast("Dai un titolo all'attività.", "warn", 2000); return; }
    const s = status.value as TaskStatus;
    const next: Task = { ...d, title: title.value.trim().slice(0, 300), status: s, priority: Number(pr.value) as Priority, estimateMin: numOrNull(est.value), due: dayOrNull(due.value), chapterId: ch.value || null, notes: notes.value.slice(0, 5000), doneAt: s === "done" ? d.doneAt ?? new Date().toISOString() : null };
    dlg.close();
    app.saveTask(t?.id ?? null, next).then(() => toast(t ? "Attività aggiornata" : "Attività creata", "ok", 1600)).catch((e) => toast((e as Error).message, "crit"));
  };
  const form = h("form", { class: "form-grid", onsubmit: (e: Event) => { e.preventDefault(); submit(); } },
    field("Titolo", title, { span2: true }),
    field("Stato", status), field("Priorità", pr),
    field("Stima", est, { hint: "In minuti" }), field("Scadenza", due),
    field("Capitolo", ch, { span2: true }),
    field("Note", notes, { span2: true }),
    h("button", { type: "submit", hidden: true, tabindex: "-1" }),
  );
  const foot: Node[] = [];
  if (t) foot.push(button({ label: "Elimina", icon: "trash", kind: "ghost", onClick: async () => {
    dlg.close();
    if (await confirmDialog({ title: "Eliminare l'attività?", text: `«${d.title}» verrà eliminata definitivamente.`, ok: "Elimina", danger: true })) {
      app.deleteTask(t.id).then(() => toast("Attività eliminata", "ok", 1600)).catch((e) => toast((e as Error).message, "crit"));
    }
  } }), h("span", { class: "spacer" }));
  foot.push(button({ label: "Annulla", kind: "ghost", onClick: () => dlg.close() }), button({ label: t ? "Salva" : "Crea attività", kind: "primary", onClick: submit }));
  const dlg = openDialog({ title: t ? "Modifica attività" : "Nuova attività", body: form, foot });
}
