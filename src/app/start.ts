/**
 * «Sto iniziando la tesi»: legge la documentazione che lo studente indica, chiede a Claude una
 * proposta di indice e di ricerche, calcola il piano a ritroso. Tutto resta una proposta finché lo
 * studente non la accetta (attività nel Piano, documento nuovo su Drive).
 */
import { app } from "./state";
import { logAi } from "./aiLog";
import { sampleError } from "./sources";
import { cap } from "../runtime/caps";
import { readContent, downloadBytes, createDocFromMarkdown, MIME } from "../sources/drive";
import { pdfPages, browserDocxDeps } from "../sources/libs";
import { parseDocx } from "../core/docx";
import { START_INSTRUCTIONS, parseProposal, outlineMarkdown, backwardPlan, type StartProposal } from "../core/startPlan";
import { newTask } from "../data/schema";
import type { DriveFile } from "../runtime/mcpResult";

export interface StartDoc { name: string; text: string }

const MAX_DOC_CHARS = 40_000;
const MAX_TOTAL = 90_000;

function clip(t: string): string {
  const s = t.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return s.length > MAX_DOC_CHARS ? s.slice(0, MAX_DOC_CHARS) + "\n[… testo tagliato]" : s;
}

async function textFromBytes(bytes: Uint8Array, name: string, mime?: string): Promise<string> {
  if (mime === "application/pdf" || /\.pdf$/i.test(name)) return (await pdfPages(bytes)).map((p, i) => `[p. ${i + 1}] ${p}`).join("\n");
  if (/\.docx$/i.test(name) || mime === MIME.docx) return (await parseDocx(bytes, await browserDocxDeps())).blocks.map((b) => b.text).join("\n\n");
  return new TextDecoder().decode(bytes);
}

export async function readLocalFile(f: File): Promise<StartDoc> {
  return { name: f.name, text: clip(await textFromBytes(new Uint8Array(await f.arrayBuffer()), f.name, f.type)) };
}

export async function readDriveFile(f: DriveFile): Promise<StartDoc> {
  if (f.mimeType === MIME.gdoc) return { name: f.title, text: clip(await readContent(f.id)) };
  return { name: f.title, text: clip(await textFromBytes(await downloadBytes(f.id), f.title, f.mimeType)) };
}

export async function propose(input: { topic: string; goal: string; constraints: string; docs: StartDoc[] }): Promise<StartProposal> {
  const sample = await cap("sample");
  if (!sample) throw new Error("Claude non è disponibile in questa vista.");
  const p = app.data.project;
  let budget = MAX_TOTAL;
  const docs = input.docs.map((d) => { const t = d.text.slice(0, Math.max(0, budget)); budget -= t.length; return t ? `--- ${d.name} ---\n${t}` : ""; }).filter(Boolean);
  const prompt = [
    START_INSTRUCTIONS, "",
    p?.title ? `Titolo provvisorio: ${p.title}` : "", p?.course ? `Corso di laurea: ${p.course}` : "", p?.deadline ? `Consegna prevista: ${p.deadline}` : "",
    `Argomento: ${input.topic || "(non indicato)"}`, `Obiettivo: ${input.goal || "(non indicato)"}`, input.constraints ? `Vincoli e indicazioni del relatore: ${input.constraints}` : "",
    docs.length ? `\nDocumentazione fornita dallo studente:\n${docs.join("\n\n")}` : "\nNessuna documentazione allegata.",
  ].filter((x) => x !== "").join("\n");
  let v: unknown;
  try { v = await sample.json(prompt, { modelTier: "default" }); } catch (e) { throw new Error(sampleError(e)); }
  const proposal = parseProposal(v);
  if (!proposal.chapters.length) throw new Error("Claude non ha proposto un indice: riprova aggiungendo qualche dettaglio sull'obiettivo.");
  void logAi({ kind: "avvio", what: input.topic || input.goal, tier: "default", inChars: prompt.length, outChars: JSON.stringify(v).length });
  return proposal;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function planFor(proposal: StartProposal) {
  const deadline = app.data.project?.deadline;
  if (!deadline) return null;
  return backwardPlan(proposal.chapters, today(), deadline);
}

/** Aggiunge le attività del piano al Piano. Le attività legate ai capitoli si collegano quando i capitoli esistono. */
export async function addPlanTasks(proposal: StartProposal): Promise<number> {
  const plan = planFor(proposal);
  if (!plan) throw new Error("Imposta prima la data di consegna.");
  const live = app.data.chapters.filter((c) => !c.data.missing);
  const norm = (s: string) => s.toLowerCase().replace(/^\d+[.)]?\s*/, "").trim();
  let order = Date.now();
  for (const t of plan.tasks) {
    const title = t.chapter != null ? proposal.chapters[t.chapter]?.title : null;
    const ch = title ? live.find((c) => norm(c.data.title) === norm(title)) : undefined;
    await app.saveTask(null, newTask({ title: t.title, due: t.due, estimateMin: t.estimateMin, chapterId: ch?.id ?? null, priority: t.phase === "chiusura" ? 2 : 1, notes: "Dal piano di avvio (date calcolate dall'app a ritroso dalla consegna).", order: order++ }));
  }
  await app.saveStart({ tasksCreatedAt: new Date().toISOString() });
  return plan.tasks.length;
}

/** Crea un Google Doc NUOVO con l'indice e lo imposta come documento della tesi. */
export async function createThesisDoc(proposal: StartProposal): Promise<DriveFile> {
  const title = app.data.project?.title || "Tesi";
  const f = await createDocFromMarkdown(title, app.data.project?.driveFolderId ?? null, outlineMarkdown(title, proposal.chapters));
  await app.saveStart({ docCreatedAt: new Date().toISOString() });
  return f;
}
