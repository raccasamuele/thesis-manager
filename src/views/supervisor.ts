/**
 * Relatore (F4): prossimo incontro con il briefing (fatti dell'app + punti proposti da Claude),
 * azioni concordate ancora aperte, elenco degli incontri con decisioni e appunti, condivisione in
 * sola lettura con il relatore. Vista del relatore: solo l'istantanea pubblicata.
 */
import { h, clear, append } from "../ui/dom";
import { icon } from "../icons";
import { panel, empty, button, bar } from "../ui/widgets";
import { field, select, textarea, input, dayOrNull } from "../ui/form";
import { openDialog, confirmDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import {
  sup, newMeeting, saveMeeting, deleteMeeting, meetingsSplit, nextMeeting, pendingActions, actionDone, generateBriefing, extractNotes,
  actionsToTasks, saveShare, publishShared, unpublishShared, buildShared,
} from "../app/supervisor";
import { createDocFromMarkdown } from "../sources/drive";
import { saveToComputer } from "../app/sources";
import { MODE_LABEL, briefingMarkdown, dayOf, type Meeting, type MeetingAction, type SharedStatus } from "../core/supervisor";
import { fmtDayLong, fmtDayShort, fmtWeekday, fmtInt, parseDay, daysBetween, dayKey, relativeDays, ago } from "../core/format";
import { chapterLabel } from "./plan";
import type { Doc } from "../data/store";

const lines = (s: string) => s.split("\n").map((x) => x.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
const nn = (xs: Array<Node | null | undefined | false>) => xs.filter(Boolean) as Node[];
const rid = () => Math.random().toString(36).slice(2, 10);

export function whenLabel(when: string, long = true): string {
  const d = parseDay(when);
  const time = when.length > 10 ? ` · ${when.slice(11, 16)}` : "";
  const rel = relativeDays(daysBetween(parseDay(dayKey(new Date())), d));
  return `${long ? fmtWeekday(d) + " " : ""}${fmtDayLong(d)}${time} (${rel})`;
}

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copiato`, "ok", 1500); } catch { toast("Copia non riuscita.", "warn"); }
}

function busy<T>(btn: HTMLButtonElement, label: string, fn: () => Promise<T>): Promise<T | undefined> {
  const prev = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = label;
  return fn().catch((e) => { toast((e as Error).message, "crit"); return undefined; }).finally(() => { btn.disabled = false; btn.innerHTML = prev; });
}

/* ---------------- prossimo incontro e briefing ---------------- */

function briefingBlock(m: Doc<Meeting>): HTMLElement {
  const b = m.data.briefing;
  const refresh = button({ label: b ? "Aggiorna i fatti" : "Prepara il briefing", icon: "sync", size: "sm", onClick: () => void busy(refresh, "Calcolo…", () => generateBriefing(m.id, false)) });
  const ask = button({ label: b?.points.length ? "Riproponi i punti" : "Proponi punti con Claude", icon: "chat", size: "sm", onClick: () => void busy(ask, "Claude sta pensando…", () => generateBriefing(m.id, true)) });
  ask.disabled = !sup.canSample;
  if (!sup.canSample) ask.title = "Claude non è disponibile in questa vista";
  const md = () => briefingMarkdown(m.data, app.data.project?.title ?? "");
  const name = `Briefing ${dayOf(m.data.when)}`;
  const exp = b ? [
    button({ label: "Copia", icon: "copy", size: "sm", kind: "ghost", onClick: () => void copy(md(), "Briefing") }),
    button({ label: "Scarica .md", icon: "download", size: "sm", kind: "ghost", onClick: () => void saveToComputer(`${name}.md`, md(), "text/markdown").catch((e) => toast((e as Error).message, "crit")) }),
    (() => { const d = button({ label: "Crea Doc su Drive", icon: "file-text", size: "sm", kind: "ghost", onClick: () => void busy(d, "Creo il Doc…", async () => { const f = await createDocFromMarkdown(name, app.data.project?.driveFolderId ?? null, md()); toast(`Creato «${f.title}» su Drive`, "ok"); }) }); return d; })(),
  ] : [];
  return h("div", { class: "sv-brief" },
    b ? h("div", { class: "sv-facts" },
      h("span", { class: "origin origin-data" }, icon("database"), `Dati dell'app · ${ago(Date.now() - Date.parse(b.at))}`),
      h("ul", null, b.facts.map((f) => h("li", { text: f })))) : h("p", { class: "hint", text: "Il briefing raccoglie dai dati dell'app cosa è cambiato dall'ultimo incontro: parole, capitoli, attività, segnalazioni e azioni rimaste aperte. Claude può aggiungere i punti da discutere." }),
    b?.points.length ? h("div", { class: "suggestion sv-points" },
      h("span", { class: "origin origin-suggestion" }, icon("chat"), "Punti proposti da Claude"),
      h("ol", null, b.points.map((p) => h("li", { text: p })))) : null,
    h("div", { class: "btn-row" }, refresh, ask, h("span", { class: "spacer" }), exp),
  );
}

function nextPanel(): HTMLElement {
  const m = nextMeeting();
  if (!m) {
    return panel({ title: "Prossimo incontro", icon: "calendar", body: empty({ icon: "calendar", title: "Nessun incontro in programma", text: "Segna il prossimo incontro con il relatore: prima dell'incontro l'app prepara un briefing con quello che hai fatto, e dopo trasformi gli appunti in decisioni e attività.", action: button({ label: "Fissa un incontro", icon: "plus", kind: "primary", onClick: () => openMeetingDialog(null) }) }) });
  }
  return panel({
    title: "Prossimo incontro", icon: "calendar",
    actions: [button({ label: "Apri", icon: "edit", size: "sm", kind: "ghost", onClick: () => openMeetingDialog(m.id) })],
    body: nn([
      h("div", { class: "sv-next" },
        h("p", { class: "sv-when", text: whenLabel(m.data.when) }),
        h("p", { class: "hint", text: [m.data.title, MODE_LABEL[m.data.mode]].filter(Boolean).join(" · ") })),
      m.data.topics.length ? h("div", { class: "sv-topics" }, h("span", { class: "origin origin-data" }, icon("list"), "Argomenti che vuoi affrontare"), h("ul", null, m.data.topics.map((t) => h("li", { text: t })))) : null,
      briefingBlock(m),
    ]),
  });
}

/* ---------------- azioni aperte ---------------- */

async function setActionDone(meetingId: string, actionId: string, done: boolean) {
  const m = sup.meetings.find((x) => x.id === meetingId);
  if (!m) return;
  await saveMeeting(meetingId, { ...m.data, actions: m.data.actions.map((a) => (a.id === actionId ? { ...a, done } : a)) });
}

function actionsPanel(): HTMLElement | null {
  const open = pendingActions();
  if (!open.length) return null;
  return panel({
    title: "Azioni concordate", icon: "flag", count: open.length, flush: true,
    body: h("ul", { class: "sv-actions" }, open.map(({ meetingId, action: a, from }) => {
      const cb = h("input", { type: "checkbox", class: "check", "aria-label": `Fatto: ${a.text}` });
      cb.addEventListener("change", () => void setActionDone(meetingId, a.id, cb.checked).catch((e) => toast((e as Error).message, "crit")));
      const toPlan = !a.taskId ? (() => { const b = button({ label: "Al Piano", icon: "plus", size: "sm", kind: "ghost", title: "Crea un'attività nel Piano", onClick: () => void busy(b, "…", async () => { await actionsToTasks(meetingId, [a.id]); toast("Attività aggiunta al Piano", "ok", 1500); }) }); return b; })() : h("span", { class: "hint", text: "nel Piano" });
      return h("li", { class: "sv-action" }, cb,
        h("span", { class: "grow" }, h("span", { text: a.text }), h("span", { class: "hint", text: ` · ${[`incontro del ${fmtDayShort(parseDay(from))}`, a.chapterId ? `cap. ${chapterLabel(a.chapterId)}` : "", a.due ? `entro il ${fmtDayShort(parseDay(a.due))}` : ""].filter(Boolean).join(" · ")}` })),
        toPlan);
    })),
  });
}

/* ---------------- elenco degli incontri ---------------- */

function meetingRow(m: Doc<Meeting>, past: boolean): HTMLElement {
  const d = m.data;
  const done = d.actions.filter(actionDone).length;
  const meta = [MODE_LABEL[d.mode], d.decisions.length ? `${d.decisions.length} ${d.decisions.length === 1 ? "decisione" : "decisioni"}` : "", d.actions.length ? `azioni ${done}/${d.actions.length}` : "", past && !d.notes.trim() && !d.decisions.length ? "senza appunti" : ""].filter(Boolean).join(" · ");
  return h("li", null, h("button", { type: "button", class: "sv-row", onclick: () => openMeetingDialog(m.id) },
    icon(past ? "check-circle" : "calendar"),
    h("span", { class: "grow" }, h("span", { class: "sv-row-t", text: `${whenLabel(d.when, false)}${d.title ? ` · ${d.title}` : ""}` }), h("span", { class: "hint", text: meta })),
    icon("chevron-right")));
}

function meetingsPanel(): HTMLElement {
  const { upcoming, past } = meetingsSplit();
  const all = [...upcoming.slice(1), ...past];
  return panel({
    title: "Incontri", icon: "supervisor", count: sup.meetings.length || undefined, flush: !!all.length,
    actions: [button({ label: "Nuovo incontro", icon: "plus", size: "sm", onClick: () => openMeetingDialog(null) })],
    body: all.length
      ? h("ul", { class: "sv-list" }, upcoming.slice(1).map((m) => meetingRow(m, false)), past.map((m) => meetingRow(m, true)))
      : h("p", { class: "hint", text: sup.meetings.length ? "Gli incontri passati compariranno qui, con decisioni e azioni." : "Ancora nessun incontro registrato." }),
  });
}

/* ---------------- condivisione ---------------- */

function sharePanel(): HTMLElement {
  const s = sup.share;
  const can = sup.isOwner && app.data.persistent;
  const student = input(s.student, { placeholder: "Nome e cognome", onChange: (v) => void saveShare({ student: v.trim() }) });
  const toggle = (k: keyof typeof s.include, label: string) => {
    const cb = h("input", { type: "checkbox", class: "check", checked: s.include[k] });
    cb.addEventListener("change", () => void saveShare({ include: { ...sup.share.include, [k]: cb.checked } }));
    return h("label", { class: "check-line" }, cb, label);
  };
  const pub = button({ label: s.publishedAt ? "Aggiorna lo stato condiviso" : "Condividi con il relatore", icon: "upload", kind: s.publishedAt ? "default" : "primary", size: "sm", onClick: () => void busy(pub, "Pubblico…", async () => { await publishShared(); toast("Stato condiviso aggiornato", "ok"); }) });
  const unpub = s.publishedAt ? button({ label: "Ritira", icon: "x-circle", size: "sm", kind: "ghost", onClick: async () => {
    if (await confirmDialog({ title: "Ritirare lo stato condiviso?", text: "Chi apre l'app con il tuo link non vedrà più lo stato della tesi.", ok: "Ritira", danger: true })) await unpublishShared().then(() => toast("Stato ritirato", "ok")).catch((e) => toast((e as Error).message, "crit"));
  } }) : null;
  pub.disabled = !can;
  const preview = buildShared();
  return panel({
    title: "Condividi con il relatore", icon: "link",
    body: nn([
      h("p", { class: "hint", text: "Il relatore apre l'app con il link che gli mandi tu e vede, in sola lettura, solo un riepilogo: titolo, capitoli con stato e parole, avanzamento, prossimo incontro e, se vuoi, decisioni e azioni. Mai il testo della tesi, gli appunti, le fonti o le segnalazioni. Lo aggiorni tu quando vuoi." }),
      !can ? h("div", { class: "notice", dataset: { kind: "warn" } }, icon("lock"), h("span", { text: app.data.persistent ? "Solo chi ha pubblicato l'app può condividere lo stato." : "Nell'anteprima locale non c'è un database da condividere." })) : null,
      h("div", { class: "sv-share-grid" },
        field("Il tuo nome, come lo vedrà il relatore", student),
        h("div", { class: "stack-sm" }, toggle("topics", "Argomenti del prossimo incontro"), toggle("decisions", "Decisioni prese"), toggle("actions", "Azioni concordate e stato"))),
      h("p", { class: "hint num", text: `Verranno condivisi ${preview.chapters.length} capitoli, ${fmtInt(preview.totalWords)} parole${preview.decisions.length ? `, ${preview.decisions.length} decisioni` : ""}${preview.actions.length ? `, ${preview.actions.length} azioni` : ""}.` }),
      h("div", { class: "btn-row" }, pub, unpub, h("span", { class: "spacer" }), s.publishedAt ? h("span", { class: "hint", text: `Condiviso ${ago(Date.now() - Date.parse(s.publishedAt))}` }) : h("span", { class: "hint", text: "Non condiviso" })),
    ]),
  });
}

export function renderSupervisor(root: HTMLElement): void {
  clear(root);
  append(root, [
    !sup.canSample ? h("div", { class: "notice", dataset: { kind: "warn" } }, icon("plug-off"), h("span", { text: "Claude non è disponibile in questa vista: briefing e appunti funzionano con i soli dati dell'app." })) : null,
    nextPanel(),
    actionsPanel(),
    meetingsPanel(),
    sharePanel(),
  ]);
}

/* ---------------- dialogo dell'incontro ---------------- */

export function openMeetingDialog(id: string | null): void {
  const existing = id ? sup.meetings.find((m) => m.id === id) : null;
  const m: Meeting = existing ? structuredClone(existing.data) : newMeeting();
  const live = app.data.chapters.filter((c) => !c.data.missing);
  const toPlan = new Set<string>();

  const date = input(dayOf(m.when), { type: "date" });
  const time = input(m.when.length > 10 ? m.when.slice(11, 16) : "", { type: "time" });
  const title = input(m.title, { placeholder: "Es. revisione del capitolo 2" });
  const mode = select<Meeting["mode"]>(m.mode, (Object.keys(MODE_LABEL) as Array<Meeting["mode"]>).map((k) => [k, MODE_LABEL[k]]));
  const topics = textarea(m.topics.join("\n"), { rows: 3, placeholder: "Un argomento per riga" });
  const notes = textarea(m.notes, { rows: 6, placeholder: "Appunti dell'incontro, anche disordinati" });
  const decisions = textarea(m.decisions.join("\n"), { rows: 3, placeholder: "Una decisione per riga" });
  const actionsBox = h("div", { class: "sv-edit-actions" });

  const renderActions = () => {
    clear(actionsBox);
    if (!m.actions.length) actionsBox.append(h("p", { class: "hint", text: "Nessuna azione. Aggiungila a mano o estraila dagli appunti con Claude." }));
    for (const a of m.actions) {
      const done = h("input", { type: "checkbox", class: "check", checked: a.done, "aria-label": "Fatta" });
      done.addEventListener("change", () => { a.done = done.checked; });
      const text = input(a.text, { placeholder: "Cosa fare", onInput: (v) => { a.text = v; } });
      text.setAttribute("aria-label", "Azione");
      const ch = select(a.chapterId ?? "", [["", "Nessun capitolo"], ...live.map((c) => [c.id, chapterLabel(c.id) ?? c.data.title] as [string, string])], (v) => { a.chapterId = v || null; });
      ch.setAttribute("aria-label", "Capitolo");
      const due = input(a.due ?? "", { type: "date", onChange: (v) => { a.due = dayOrNull(v); } });
      due.setAttribute("aria-label", "Scadenza");
      const plan = a.taskId ? h("span", { class: "hint", text: "nel Piano" }) : (() => {
        const cb = h("input", { type: "checkbox", class: "check", checked: toPlan.has(a.id) });
        cb.addEventListener("change", () => { if (cb.checked) toPlan.add(a.id); else toPlan.delete(a.id); });
        return h("label", { class: "check-line sv-plan" }, cb, "Al Piano");
      })();
      const del = button({ label: "Togli l'azione", icon: "trash", iconOnly: true, size: "sm", kind: "ghost", onClick: () => { m.actions = m.actions.filter((x) => x !== a); toPlan.delete(a.id); renderActions(); } });
      actionsBox.append(h("div", { class: "sv-edit-action" }, done, text, ch, due, plan, del));
    }
  };
  renderActions();
  const addAction = button({ label: "Aggiungi azione", icon: "plus", size: "sm", kind: "ghost", onClick: () => { m.actions.push({ id: rid(), text: "", chapterId: null, due: null, done: false, taskId: null }); renderActions(); (actionsBox.querySelector<HTMLInputElement>(".sv-edit-action:last-child input:not([type=checkbox])"))?.focus(); } });

  const extracted = h("div", { class: "sv-extracted", "aria-live": "polite" });
  const extract = button({ label: "Estrai decisioni e azioni", icon: "chat", size: "sm", onClick: () => void busy(extract, "Claude legge gli appunti…", async () => {
    const r = await extractNotes(notes.value);
    const known = new Set(lines(decisions.value).map((x) => x.toLowerCase()));
    const newDec = r.decisions.filter((x) => !known.has(x.toLowerCase()));
    if (newDec.length) decisions.value = [...lines(decisions.value), ...newDec].join("\n");
    const have = new Set(m.actions.map((a) => a.text.toLowerCase()));
    const added: MeetingAction[] = r.actions.filter((a) => !have.has(a.text.toLowerCase())).map((a) => ({ id: rid(), text: a.text, chapterId: a.chapterId, due: a.due, done: false, taskId: null }));
    m.actions.push(...added);
    added.forEach((a) => toPlan.add(a.id));
    if (r.questions.length) topics.value = [...lines(topics.value), ...r.questions.map((q) => `Da chiarire: ${q}`)].join("\n");
    renderActions();
    clear(extracted);
    extracted.append(h("div", { class: "suggestion sv-ex" }, h("span", { class: "origin origin-suggestion" }, icon("chat"), "Proposta di Claude"),
      h("span", { text: `${newDec.length === 1 ? "1 decisione" : `${newDec.length} decisioni`} e ${added.length === 1 ? "1 azione aggiunta" : `${added.length} azioni aggiunte`} qui sotto${r.questions.length ? `, ${r.questions.length === 1 ? "1 dubbio" : `${r.questions.length} dubbi`} tra gli argomenti` : ""}. Controllale prima di salvare: le azioni con «Al Piano» diventano attività.` })));
  }) });
  extract.disabled = !sup.canSample;
  if (!sup.canSample) extract.title = "Claude non è disponibile in questa vista";

  const save = button({ label: "Salva", kind: "primary", onClick: () => void busy(save, "Salvo…", async () => {
    const day = dayOrNull(date.value);
    if (!day) { toast("Indica la data dell'incontro.", "warn"); date.focus(); return; }
    const data: Meeting = {
      ...m,
      when: time.value ? `${day}T${time.value}` : day,
      title: title.value.trim(), mode: mode.value as Meeting["mode"],
      topics: lines(topics.value), notes: notes.value, decisions: lines(decisions.value),
      actions: m.actions.map((a) => ({ ...a, text: a.text.trim() })).filter((a) => a.text),
    };
    const mid = await saveMeeting(id, data);
    const ids = data.actions.filter((a) => toPlan.has(a.id)).map((a) => a.id);
    const n = ids.length ? await actionsToTasks(mid, ids) : 0;
    d.close();
    toast(n ? `Incontro salvato · ${n} ${n === 1 ? "attività aggiunta" : "attività aggiunte"} al Piano` : "Incontro salvato", "ok");
  }) });
  const del = existing ? button({ label: "Elimina", icon: "trash", kind: "ghost", onClick: async () => {
    if (!(await confirmDialog({ title: "Eliminare l'incontro?", text: "Si perdono appunti, decisioni e azioni dell'incontro. Le attività già create nel Piano restano.", ok: "Elimina", danger: true }))) return;
    d.close();
    await deleteMeeting(existing.id).catch((e) => toast((e as Error).message, "crit"));
  } }) : null;

  const d = openDialog({
    title: existing ? "Incontro con il relatore" : "Nuovo incontro",
    wide: true,
    body: [
      h("div", { class: "sv-form-grid" }, field("Data", date), field("Ora (facoltativa)", time), field("Modalità", mode), field("Titolo", title)),
      field("Argomenti da affrontare", topics),
      h("div", { class: "field" }, h("span", { class: "field-label-row" }, h("label", { text: "Appunti" }), h("span", { class: "spacer" }), extract), notes, extracted),
      field("Decisioni", decisions),
      h("div", { class: "field" }, h("span", { class: "field-label-row" }, h("label", { text: "Azioni" }), h("span", { class: "spacer" }), addAction), actionsBox),
    ],
    foot: [del, h("span", { class: "spacer" }), button({ label: "Annulla", kind: "ghost", onClick: () => d.close() }), save].filter(Boolean) as Node[],
  });
}

/* ---------------- vista del relatore (sola lettura) ---------------- */

export function renderSharedView(root: HTMLElement, s: SharedStatus, opts: { onUseApp: () => void }): void {
  clear(root);
  const today = parseDay(dayKey(new Date()));
  const left = s.deadline ? daysBetween(today, parseDay(s.deadline)) : null;
  const pct = Math.round(s.progress * 100);
  append(root, [
    h("div", { class: "notice", dataset: { kind: "info" } }, icon("lock"), h("span", { text: `Stato della tesi condiviso dallo studente, in sola lettura. Aggiornato ${ago(Date.now() - Date.parse(s.updatedAt))}.` })),
    h("section", { class: "panel sv-shared-head" },
      h("div", { class: "panel-body" },
        h("h1", { class: "sv-shared-title", text: s.title || "Tesi" }),
        h("p", { class: "hint", text: [s.student, s.course].filter(Boolean).join(" · ") }),
        h("div", { class: "sv-kpis" },
          h("div", null, h("span", { class: "sv-kpi num", text: `${pct}%` }), h("span", { class: "hint", text: "avanzamento" }), bar(s.progress, s.progress >= 1)),
          h("div", null, h("span", { class: "sv-kpi num", text: fmtInt(s.totalWords) }), h("span", { class: "hint", text: s.targetWords ? `parole su ${fmtInt(s.targetWords)}` : "parole" })),
          left != null ? h("div", null, h("span", { class: "sv-kpi num", text: fmtInt(Math.abs(left)) }), h("span", { class: "hint", text: left >= 0 ? `giorni alla consegna (${fmtDayLong(parseDay(s.deadline!))})` : "giorni dalla consegna prevista" })) : null))),
    panel({
      title: "Capitoli", icon: "thesis", count: s.chapters.length, flush: true,
      body: s.chapters.length ? h("table", { class: "sv-table" },
        h("thead", null, h("tr", null, h("th", { scope: "col", text: "Capitolo" }), h("th", { scope: "col", text: "Stato" }), h("th", { scope: "col", class: "num", text: "Parole" }))),
        h("tbody", null, s.chapters.map((c) => h("tr", null, h("td", { text: `${c.n}. ${c.title}` }), h("td", { text: c.status }), h("td", { class: "num", text: c.target ? `${fmtInt(c.words)} / ${fmtInt(c.target)}` : fmtInt(c.words) })))))
        : h("p", { class: "hint", text: "Nessun capitolo." }),
    }),
    s.nextMeeting ? panel({ title: "Prossimo incontro", icon: "calendar", body: nn([
      h("p", { class: "sv-when", text: whenLabel(s.nextMeeting.when) }),
      s.nextMeeting.title ? h("p", { class: "hint", text: s.nextMeeting.title }) : null,
      s.nextMeeting.topics.length ? h("ul", { class: "sv-plain" }, s.nextMeeting.topics.map((t) => h("li", { text: t }))) : null,
    ]) }) : null,
    s.decisions.length ? panel({ title: "Decisioni prese", icon: "flag", body: h("ul", { class: "sv-plain" }, s.decisions.map((x) => h("li", null, h("span", { class: "hint num", text: `${fmtDayShort(parseDay(x.date))} · ` }), x.text))) }) : null,
    s.actions.length ? panel({ title: "Azioni concordate", icon: "list", body: h("ul", { class: "sv-plain" }, s.actions.map((a) => h("li", null, icon(a.done ? "check-circle" : "circle"), " ", a.done ? "Fatta: " : "Da fare: ", a.text, a.due ? h("span", { class: "hint", text: ` · entro il ${fmtDayLong(parseDay(a.due))}` }) : null))) }) : null,
    h("p", { class: "hint sv-own" }, "Vuoi usare Thesis Manager per una tua tesi? ", (() => { const b = h("button", { type: "button", class: "link-btn", text: "Apri l'app con i tuoi dati" }); b.addEventListener("click", opts.onUseApp); return b; })()),
  ]);
}
