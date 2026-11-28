/**
 * Discussione (F5): scaletta a tempo della presentazione con prova cronometrata, domande probabili
 * della commissione, prove di risposta a voce (dettatura) o scritte con statistiche del codice e
 * commento di Claude. Le domande si possono ascoltare (voce).
 */
import { h, clear, append } from "../ui/dom";
import { icon } from "../icons";
import { panel, empty, button, kbd } from "../ui/widgets";
import { field, select, textarea, input } from "../ui/form";
import { openDialog, confirmDialog } from "../ui/dialog";
import { toast } from "../ui/toast";
import { app } from "../app/state";
import { cap } from "../runtime/caps";
import { def, savePrefs, saveQuestion, deleteQuestion, newQuestion, generateQuestions, recordAttempt, type QuestionDoc } from "../app/defense";
import { presentationPlan, fmtClock, speechStats, AREA_LABEL, type QuestionArea, type PlanSection } from "../core/defense";
import { chapterLabel } from "./plan";
import type { Doc } from "../data/store";

const nn = (xs: Array<Node | null | undefined | false>) => xs.filter(Boolean) as Node[];
let canSample = false;
export const setDefenseSample = (v: boolean) => { canSample = v; };

function busy(btn: HTMLButtonElement, label: string, fn: () => Promise<unknown>) {
  const prev = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = label;
  return fn().catch((e) => toast((e as Error).message, "crit")).finally(() => { btn.disabled = false; btn.innerHTML = prev; });
}

async function speak(text: string) {
  const t = await cap("tts");
  if (!t) return;
  t.speak(text).catch(() => undefined);
}

const plan = (): PlanSection[] => presentationPlan(app.data.chapters.filter((c) => !c.data.missing).map((c) => ({ title: c.data.title, words: c.data.words })), def.prefs.minutes);

/* ---------------- prova a tempo ---------------- */

function rehearse(): void {
  const sections = plan();
  const actual = sections.map(() => 0);
  let i = 0;
  let last = Date.now();
  const start = last;
  const clock = h("div", { class: "df-clock num", "aria-live": "off" });
  const now = h("p", { class: "df-now" });
  const next = h("p", { class: "hint" });
  const bars = h("ol", { class: "df-bars" });
  const total = sections.reduce((a, s) => a + s.minutes * 60, 0);
  const paint = () => {
    const t = Date.now();
    actual[i] += (t - last) / 1000;
    last = t;
    const left = sections[i].minutes * 60 - actual[i];
    clock.textContent = fmtClock(left);
    clock.classList.toggle("over", left < 0);
    now.textContent = `${i + 1}/${sections.length} · ${sections[i].title}`;
    next.textContent = i + 1 < sections.length ? `Poi: ${sections[i + 1].title} · totale ${fmtClock((t - start) / 1000)} su ${fmtClock(total)}` : `Ultima parte · totale ${fmtClock((t - start) / 1000)} su ${fmtClock(total)}`;
    clear(bars);
    sections.forEach((s, k) => bars.append(h("li", { class: k === i ? "cur" : k < i ? "done" : "" }, h("span", { class: "grow", text: s.title }), h("span", { class: "num", text: `${k <= i ? fmtClock(actual[k]) : "–"} / ${fmtClock(s.minutes * 60)}` }))));
  };
  const timer = setInterval(paint, 250);
  const finish = () => {
    clearInterval(timer);
    paint();
    void savePrefs({ lastRun: { at: new Date().toISOString(), sections: sections.map((s, k) => ({ title: s.title, planned: s.minutes * 60, actual: Math.round(actual[k]) })) } }).catch(() => undefined);
    d.close();
  };
  const advance = () => { paint(); if (i + 1 < sections.length) { i++; paint(); } else finish(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === " " || e.key === "ArrowRight") { e.preventDefault(); advance(); } };
  document.addEventListener("keydown", onKey);
  const nextBtn = button({ label: "Parte successiva", icon: "chevron-right", kind: "primary", onClick: advance });
  const d = openDialog({
    title: "Prova a tempo della presentazione",
    body: [clock, now, next, bars, h("p", { class: "hint" }, kbd("Spazio"), " o ", kbd("→"), " per passare alla parte successiva, ", kbd("Esc"), " per interrompere.")],
    foot: [button({ label: "Termina", kind: "ghost", onClick: finish }), nextBtn],
    onClose: () => { clearInterval(timer); document.removeEventListener("keydown", onKey); },
  });
  paint();
  nextBtn.focus();
}

function planPanel(): HTMLElement {
  const sections = plan();
  const minutes = input(String(def.prefs.minutes), { type: "number", min: "3", step: "1", onChange: (v) => { const n = Number(v); if (n >= 3 && n <= 90) void savePrefs({ minutes: n }); } });
  minutes.classList.add("df-min");
  minutes.setAttribute("aria-label", "Minuti della presentazione");
  const run = def.prefs.lastRun;
  return panel({
    title: "Presentazione", icon: "clock",
    actions: [button({ label: "Prova a tempo", icon: "clock", size: "sm", kind: "primary", onClick: rehearse })],
    body: nn([
      h("p", { class: "df-minrow" }, h("span", { class: "hint", text: "Durata concessa" }), minutes, h("span", { class: "hint", text: "minuti, divisi in proporzione alle parole dei capitoli" })),
      h("ol", { class: "df-bars" }, sections.map((s) => {
        const r = run?.sections.find((x) => x.title === s.title);
        return h("li", null, h("span", { class: "grow", text: s.title }), r ? h("span", { class: "hint num" + (r.actual > r.planned * 1.15 ? " df-over" : ""), text: `ultima prova ${fmtClock(r.actual)}` }) : null, h("span", { class: "num", text: fmtClock(s.minutes * 60) }));
      })),
      run ? h("p", { class: "hint", text: `Ultima prova: ${fmtClock(run.sections.reduce((a, s) => a + s.actual, 0))} su ${fmtClock(run.sections.reduce((a, s) => a + s.planned, 0))}.` }) : null,
    ]),
  });
}

/* ---------------- domande ---------------- */

function editQuestion(id: string | null): void {
  const q = id ? def.questions.find((x) => x.id === id)?.data : null;
  const text = textarea(q?.text ?? "", { rows: 3, placeholder: "La domanda della commissione" });
  const area = select<QuestionArea>(q?.area ?? "contesto", (Object.keys(AREA_LABEL) as QuestionArea[]).map((k) => [k, AREA_LABEL[k]]));
  const ch = select(q?.chapterId ?? "", [["", "Nessun capitolo"], ...app.data.chapters.filter((c) => !c.data.missing).map((c) => [c.id, chapterLabel(c.id) ?? c.data.title] as [string, string])]);
  const save = button({ label: "Salva", kind: "primary", onClick: () => void busy(save, "Salvo…", async () => {
    if (text.value.trim().length < 5) { toast("Scrivi la domanda.", "warn"); return; }
    await saveQuestion(id, { ...(q ?? newQuestion()), text: text.value.trim(), area: area.value as QuestionArea, chapterId: ch.value || null });
    d.close();
  }) });
  const del = id ? button({ label: "Elimina", icon: "trash", kind: "ghost", onClick: async () => { if (await confirmDialog({ title: "Eliminare la domanda?", text: "Si perdono anche le prove di risposta.", ok: "Elimina", danger: true })) { d.close(); await deleteQuestion(id); } } }) : null;
  const d = openDialog({ title: id ? "Domanda" : "Nuova domanda", body: [field("Domanda", text), h("div", { class: "gl-grid" }, field("Area", area), field("Capitolo", ch))], foot: nn([del, h("span", { class: "spacer" }), button({ label: "Annulla", kind: "ghost", onClick: () => d.close() }), save]) });
}

function practice(qd: Doc<QuestionDoc>): void {
  const q = qd.data;
  let t0 = 0;
  let elapsed = 0;
  let tick: ReturnType<typeof setInterval> | null = null;
  let dict: Awaited<ReturnType<typeof cap<"dictation">>> = null;
  let base = "";
  const clock = h("span", { class: "df-small-clock num", text: "0:00" });
  const answer = textarea("", { rows: 7, placeholder: def.canDictate ? "Premi «Rispondi a voce» e parla, oppure scrivi qui la risposta" : "Scrivi qui la risposta, come la diresti" });
  const partial = h("p", { class: "hint df-partial", "aria-live": "polite" });
  const out = h("div", { class: "stack-sm", "aria-live": "polite" });
  const startClock = () => { if (tick) return; t0 = Date.now() - elapsed * 1000; tick = setInterval(() => { elapsed = (Date.now() - t0) / 1000; clock.textContent = fmtClock(elapsed); }, 250); };
  const stopClock = () => { if (tick) clearInterval(tick); tick = null; };
  answer.addEventListener("input", startClock);
  const mic = button({ label: "Rispondi a voce", icon: "chat", size: "sm", onClick: () => {
    if (dict && mic.dataset.on) { void dict.stop(); return; }
    void cap("dictation").then((dc) => {
      if (!dc) { toast("La dettatura non è disponibile qui: scrivi la risposta.", "warn"); return; }
      dict = dc;
      base = answer.value ? answer.value.trimEnd() + " " : "";
      dc.onPartial(({ text }) => { partial.textContent = text; });
      dc.onFinal(({ text }) => { base += text.trim() + " "; answer.value = base; partial.textContent = ""; });
      dc.onState(({ state }) => { const on = state === "listening"; mic.dataset.on = on ? "1" : ""; mic.querySelector("span:last-child")!.textContent = on ? "Ferma la dettatura" : "Rispondi a voce"; if (on) startClock(); });
      dc.start().catch((e: { code?: string }) => toast(e?.code === "not_granted" ? "Dettatura non consentita: scrivi la risposta." : "La dettatura non è partita.", "warn"));
    });
  } });
  mic.disabled = !def.canDictate;
  if (!def.canDictate) mic.title = "Dettatura disponibile in Chrome, Edge o nell'app desktop di Claude";
  const listen = def.canSpeak ? button({ label: "Ascolta", icon: "chat", size: "sm", kind: "ghost", onClick: () => void speak(q.text) }) : null;
  const done = (withClaude: boolean, btn: HTMLButtonElement) => void busy(btn, withClaude ? "Claude ascolta…" : "Salvo…", async () => {
    stopClock();
    if (dict && mic.dataset.on) await dict.stop().catch(() => undefined);
    const text = answer.value.trim();
    if (!text) { toast("Prima rispondi, a voce o per iscritto.", "warn"); return; }
    const secs = Math.max(1, Math.round(elapsed));
    const s = speechStats(text, secs);
    clear(out);
    append(out, [h("div", { class: "df-stats" }, h("span", { class: "origin origin-data" }, icon("database"), "Dati della prova"),
      h("p", { class: "num", text: `${fmtClock(secs)} · ${s.words} parole${s.wpm ? ` · ${s.wpm} parole al minuto` : ""}${s.fillerTotal ? ` · ${s.fillerTotal} intercalari (${s.fillers.slice(0, 3).map(([f, n]) => `${f} ${n}`).join(", ")})` : ""}` }),
      s.notes.length ? h("ul", null, s.notes.map((n) => h("li", { text: n }))) : null)]);
    const at = await recordAttempt(qd.id, text, secs, withClaude);
    if (at.feedback) out.append(h("div", { class: "suggestion df-fb" }, h("span", { class: "origin origin-suggestion" }, icon("chat"), "Commento di Claude"),
      at.feedback.good.length ? h("div", null, h("b", { text: "Funziona" }), h("ul", null, at.feedback.good.map((g) => h("li", { text: g })))) : null,
      at.feedback.missing.length ? h("div", null, h("b", { text: "Manca o è impreciso" }), h("ul", null, at.feedback.missing.map((g) => h("li", { text: g })))) : null,
      at.feedback.better ? h("div", null, h("b", { text: "Una risposta più completa" }), h("p", { text: at.feedback.better })) : null));
  });
  const check = button({ label: "Commento di Claude", icon: "chat", kind: "primary", onClick: () => done(true, check) });
  check.disabled = !canSample;
  const saveOnly = button({ label: "Salva la prova", kind: "ghost", onClick: () => done(false, saveOnly) });
  const prev = q.attempts[0];
  const d = openDialog({
    title: "Prova di risposta",
    wide: true,
    body: nn([
      h("div", { class: "df-q" }, h("span", { class: "df-area", text: AREA_LABEL[q.area] }), h("p", { class: "df-qtext", text: q.text }), q.why ? h("p", { class: "interp df-why" }, h("span", { class: "origin origin-interp" }, icon("chat"), "Perché potrebbe chiederlo"), q.why) : null),
      h("div", { class: "btn-row" }, mic, listen, h("span", { class: "spacer" }), clock),
      answer, partial, out,
      prev ? h("p", { class: "hint", text: `Prova precedente: ${fmtClock(prev.seconds)}, ${prev.stats.words} parole${prev.stats.wpm ? `, ${prev.stats.wpm} al minuto` : ""}${prev.stats.fillerTotal ? `, ${prev.stats.fillerTotal} intercalari` : ""}.` }) : null,
    ]),
    foot: [button({ label: "Chiudi", kind: "ghost", onClick: () => d.close() }), saveOnly, check],
    onClose: () => { stopClock(); if (dict && mic.dataset.on) void dict.stop().catch(() => undefined); void cap("tts").then((t) => t?.stop()); },
  });
  if (def.canSpeak) void speak(q.text);
}

function questionsPanel(): HTMLElement {
  const gen = button({ label: "Proponi con Claude", icon: "chat", size: "sm", onClick: () => void busy(gen, "Claude prepara le domande…", async () => { const n = await generateQuestions(); toast(`${n} domande aggiunte`, "ok"); }) });
  gen.disabled = !canSample || !app.data.chapters.length;
  const list = def.questions;
  return panel({
    title: "Domande probabili", icon: "chat", count: list.length || undefined, flush: !!list.length,
    actions: [gen, button({ label: "Aggiungi", icon: "plus", size: "sm", kind: "ghost", onClick: () => editQuestion(null) })],
    body: list.length ? h("ul", { class: "df-list" }, list.map((q) => {
      const ready = h("input", { type: "checkbox", class: "check", checked: q.data.ready, "aria-label": "Pronta", title: "Segna come pronta" });
      ready.addEventListener("change", () => void saveQuestion(q.id, { ...q.data, ready: ready.checked }));
      const last = q.data.attempts[0];
      return h("li", null, ready,
        h("button", { type: "button", class: "df-row", onclick: () => practice(q) },
          h("span", { class: "grow" }, h("span", { class: "df-qline", text: q.data.text }), h("span", { class: "hint", text: [AREA_LABEL[q.data.area], chapterLabel(q.data.chapterId), last ? `${q.data.attempts.length === 1 ? "1 prova" : `${q.data.attempts.length} prove`}, ultima ${fmtClock(last.seconds)}` : "mai provata", q.data.origin === "claude" ? "proposta di Claude" : ""].filter(Boolean).join(" · ") })),
          h("span", { class: "btn btn-sm" }, icon("chevron-right"), "Esercitati")),
        button({ label: "Modifica", icon: "edit", size: "sm", kind: "ghost", iconOnly: true, onClick: () => editQuestion(q.id) }));
    })) : empty({ icon: "chat", title: "Nessuna domanda ancora", text: "Claude legge la struttura dei capitoli e i punti deboli emersi dalla revisione e propone le domande che la commissione potrebbe farti. Poi ti eserciti a rispondere, a voce o per iscritto, a tempo.", action: canSample ? button({ label: "Proponi le domande", icon: "chat", kind: "primary", onClick: (e) => void busy(e.currentTarget as HTMLButtonElement, "Claude prepara le domande…", () => generateQuestions()) }) : undefined }),
  });
}

export function renderDefense(root: HTMLElement): void {
  clear(root);
  const ready = def.questions.filter((q) => q.data.ready).length;
  append(root, [
    !def.canDictate ? h("div", { class: "notice", dataset: { kind: "info" } }, icon("info"), h("span", { text: "La dettatura funziona in Chrome, Edge e nell'app desktop di Claude: qui puoi rispondere per iscritto." })) : null,
    planPanel(),
    questionsPanel(),
    def.questions.length ? h("p", { class: "hint", text: `${ready} domande su ${def.questions.length} segnate come pronte.` }) : null,
  ]);
}
