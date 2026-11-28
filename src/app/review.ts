/**
 * Revisione con Claude (F3): coda sequenziale per capitolo e per lotti, segnalazioni salvate in
 * `project/findings/<id>`, memoria dei paragrafi rivisti in `project/reviews/<capitolo>` (si salva
 * dopo ogni lotto, così una revisione interrotta riprende da dove era arrivata), preferenze in
 * `project/meta/review`. Non scrive mai nella tesi.
 */
import { app } from "./state";
import { logAi } from "./aiLog";
import { sampleError } from "./sources";
import { cap } from "../runtime/caps";
import { SCHEMA_VERSION } from "../data/schema";
import type { Doc } from "../data/store";
import type { ChapterText } from "../core/chapterText";
import { shortCite } from "../core/sources";
import {
  paragraphsOf, outlineOf, selectForReview, batches, updateMemo, reviewPrompt, parseFindings, newFindings, effectiveKinds, transition, countFindings,
  KINDS, type Finding, type FindingStatus, type ReviewKind, type ReviewMemo, type Para,
} from "../core/review";

export interface ReviewPrefs { schemaVersion: number; guidelines: string; kinds: ReviewKind[] }
export interface RunState {
  running: boolean;
  label: string;
  done: number;
  total: number;
  found: number;
  error: string | null;
  finishedAt: number | null;
}

const defaultPrefs = (): ReviewPrefs => ({ schemaVersion: SCHEMA_VERSION, guidelines: "", kinds: ["linguistica", "strutturale", "tecnica", "coerenza", "citazioni"] });

export const review = {
  findings: [] as Array<Doc<Finding>>,
  prefs: defaultPrefs(),
  run: { running: false, label: "", done: 0, total: 0, found: 0, error: null, finishedAt: null } as RunState,
  /** Testi dei capitoli letti dal db, per ancorare e riconoscere i paragrafi cambiati. */
  texts: new Map<string, ChapterText>(),
  canSample: false,
};

let started = false;
let abort: AbortController | null = null;

const col = () => `${app.p.project}/findings`;
const memoPath = (chapterId: string) => `${app.p.project}/reviews/${chapterId}`;
const prefsPath = () => `${app.p.project}/meta/review`;

/** Ascolta segnalazioni e preferenze. Si chiama una volta, dopo app.init(). */
export function initReview(): void {
  if (started) return;
  started = true;
  void cap("sample").then((s) => { review.canSample = !!s; app.emit(); });
  const noop = () => undefined;
  app.store.watch(col(), (list) => {
    review.findings = list.map((d) => ({ id: d.id, data: d.data as unknown as Finding }));
    app.emit();
  }, noop);
  app.store.watchDoc(prefsPath(), (d) => {
    review.prefs = d ? { ...defaultPrefs(), ...(d as unknown as ReviewPrefs) } : defaultPrefs();
    app.emit();
  }, noop);
}

export async function savePrefs(patch: Partial<ReviewPrefs>): Promise<void> {
  review.prefs = { ...review.prefs, ...patch, schemaVersion: SCHEMA_VERSION };
  app.emit();
  await app.store.set(prefsPath(), review.prefs);
}

export async function loadText(chapterId: string, fresh = false): Promise<ChapterText | null> {
  if (!fresh && review.texts.has(chapterId)) return review.texts.get(chapterId)!;
  const raw = (await app.store.get(app.p.chapterText(chapterId)).catch(() => undefined)) as unknown as ChapterText | undefined;
  if (!raw?.blocks) return null;
  review.texts.set(chapterId, raw);
  return raw;
}

/** Impronte dei paragrafi attuali di un capitolo (null se il testo non è ancora stato letto). */
export function currentHashes(chapterId: string): Set<string> | null {
  const t = review.texts.get(chapterId);
  if (!t) return null;
  const title = app.data.chapters.find((c) => c.id === chapterId)?.data.title ?? "";
  return new Set(paragraphsOf(t.blocks, title).map((p) => p.h));
}

export function findingsOf(chapterId: string): Array<Doc<Finding>> {
  return review.findings.filter((f) => f.data.chapterId === chapterId);
}

export const counts = (chapterId?: string) => countFindings(chapterId ? findingsOf(chapterId) : review.findings);

export async function setStatus(id: string, status: FindingStatus, note?: string): Promise<void> {
  const f = review.findings.find((x) => x.id === id);
  if (!f) return;
  const next = transition(f.data, status, new Date().toISOString(), note);
  if (next === f.data) return;
  f.data = next;
  app.emit();
  await app.store.set(`${col()}/${id}`, next);
}

export async function deleteFinding(id: string): Promise<void> {
  review.findings = review.findings.filter((x) => x.id !== id);
  app.emit();
  await app.store.delete(`${col()}/${id}`);
}

function setRun(patch: Partial<RunState>) {
  Object.assign(review.run, patch);
  app.emit();
}

export function stopReview(): void {
  abort?.abort();
}

export interface PlanItem { chapterId: string; title: string; paras: number; toReview: number }

/** Quanti paragrafi verrebbero riletti, per capitolo: si mostra prima di avviare. */
export async function planReview(chapterIds: string[], kinds: ReviewKind[], full: boolean): Promise<PlanItem[]> {
  const out: PlanItem[] = [];
  for (const id of chapterIds) {
    const ch = app.data.chapters.find((c) => c.id === id);
    if (!ch) continue;
    const text = await loadText(id, true);
    const paras = text ? paragraphsOf(text.blocks, ch.data.title) : [];
    const memo = (await app.store.get(memoPath(id)).catch(() => undefined)) as unknown as ReviewMemo | undefined;
    out.push({ chapterId: id, title: ch.data.title, paras: paras.length, toReview: selectForReview(paras, memo ?? null, effectiveKinds(kinds, review.prefs.guidelines), full).length });
  }
  return out;
}

/**
 * Revisione di uno o più capitoli, un lotto alla volta. La memoria si aggiorna dopo ogni lotto
 * riuscito; un errore ferma la coda e lascia salvato ciò che è già stato fatto.
 */
export async function runReview(chapterIds: string[], kindsIn: ReviewKind[], full: boolean): Promise<void> {
  if (review.run.running) return;
  const sample = await cap("sample");
  if (!sample) { setRun({ error: "Claude non è disponibile in questa vista: la revisione non si può avviare." }); return; }
  const kinds = effectiveKinds(kindsIn, review.prefs.guidelines);
  if (!kinds.length) { setRun({ error: "Scegli almeno un tipo di revisione (le linee guida servono solo se le hai scritte)." }); return; }
  const lim = await sample.limits().catch(() => null);
  const maxChars = Math.max(4000, Math.min(24_000, Math.floor(((lim?.maxPromptBytes ?? 120_000) - 12_000) / 3)));
  const tier = kinds.includes("tecnica") ? "complex" : "default";

  type Job = { chapterId: string; title: string; batch: Para[]; all: Para[] };
  const jobs: Job[] = [];
  for (const id of chapterIds) {
    const ch = app.data.chapters.find((c) => c.id === id);
    const text = ch ? await loadText(id, true) : null;
    if (!ch || !text) continue;
    const all = paragraphsOf(text.blocks, ch.data.title);
    const memo = (await app.store.get(memoPath(id)).catch(() => undefined)) as unknown as ReviewMemo | undefined;
    for (const b of batches(selectForReview(all, memo ?? null, kinds, full), maxChars)) jobs.push({ chapterId: id, title: ch.data.title, batch: b, all });
  }
  if (!jobs.length) { setRun({ error: null, finishedAt: Date.now(), done: 0, total: 0, found: 0, label: "Nessun paragrafo nuovo o modificato da rivedere." }); return; }

  abort = new AbortController();
  const signal = abort.signal;
  setRun({ running: true, error: null, done: 0, total: jobs.length, found: 0, finishedAt: null, label: jobs[0].title });
  let found = 0;
  try {
    for (const [n, job] of jobs.entries()) {
      if (signal.aborted) break;
      setRun({ label: job.title, done: n });
      const ch = app.data.chapters.find((c) => c.id === job.chapterId)!;
      const text = review.texts.get(job.chapterId)!;
      const linked = app.data.sources.filter((s) => s.data.chapterIds.includes(job.chapterId)).slice(0, 30);
      const sources = linked.map((s) => ({ id: s.id, cite: `${shortCite(s.data)}, «${s.data.title.slice(0, 120)}»` }));
      const prompt = reviewPrompt({
        thesisTitle: app.data.project?.title ?? "", chapterTitle: ch.data.title, outline: outlineOf(text.blocks),
        objectives: ch.data.objectives.map((o) => o.text).filter(Boolean), guidelines: review.prefs.guidelines,
        kinds, paras: job.batch, sources, maxFindings: Math.min(25, 4 + job.batch.length * 2),
      });
      let raw: unknown;
      try { raw = await sample.json(prompt, { modelTier: tier, signal }); }
      catch (e) { if (signal.aborted) break; throw new Error(sampleError(e)); }
      const at = new Date().toISOString();
      const parsed = parseFindings(raw, job.batch, kinds, sources);
      const keys = new Set(findingsOf(job.chapterId).map((f) => f.data.key));
      for (const f of newFindings(parsed, job.chapterId, keys, at, SCHEMA_VERSION)) {
        const id = app.store.newId(col());
        review.findings.push({ id, data: f });
        await app.store.set(`${col()}/${id}`, f);
        found++;
      }
      const memo = (await app.store.get(memoPath(job.chapterId)).catch(() => undefined)) as unknown as ReviewMemo | undefined;
      await app.store.set(memoPath(job.chapterId), updateMemo(memo ?? null, job.batch, kinds, job.all, at, SCHEMA_VERSION));
      void logAi({ kind: "revisione", what: `${ch.data.title}: ${job.batch.length} paragrafi (${kinds.length} tipi)`, tier, inChars: prompt.length, outChars: JSON.stringify(raw ?? "").length });
      setRun({ done: n + 1, found });
    }
    const stopped = signal.aborted;
    setRun({ running: false, finishedAt: Date.now(), label: stopped ? "Revisione interrotta: ciò che è stato rivisto resta salvato." : "" });
    if (found) await app.pushActivity([{ kind: "review", title: "Revisione completata", detail: `${found} segnalazioni nuove`, at: Date.now() }]).catch(() => undefined);
  } catch (e) {
    setRun({ running: false, error: (e as Error).message, finishedAt: Date.now() });
  } finally {
    abort = null;
  }
}

export const ALL_KINDS = KINDS;
