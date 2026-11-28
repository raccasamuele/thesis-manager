/**
 * Dalla lettura di un documento allo stato dell'app: capitoli, impronte, storico parole, attività.
 * Funzione pura: riceve la lettura e lo stato precedente, restituisce cosa scrivere.
 */
import type { SourceDoc } from "./doc";
import { outline, chaptersOf, assignComments, paragraphPrints, type Section } from "./sections";
import { diffPrints, type Print } from "./fingerprint";
import { chapterTexts, type ChapterText } from "./chapterText";
import type { DocComment } from "./doc";
import type { Chapter, ChapterComment, Snapshot, ActivityItem } from "../data/schema";
import { SCHEMA_VERSION } from "../data/schema";
import { safeId } from "../data/paths";

export interface PrevChapter {
  id: string;
  data: Chapter;
}

export interface SyncInput {
  doc: SourceDoc;
  prevChapters: PrevChapter[];
  prevSnapshot: Snapshot | null;
  modifiedTime: string | null;
  now: Date;
}

export interface SyncOutput {
  chapters: Array<{ id: string; data: Chapter; isNew: boolean }>;
  snapshot: Snapshot;
  historyDay: { total: number; byChapter: Record<string, number> };
  activity: ActivityItem[];
  stats: { chapters: number; words: number; comments: number; added: number; removed: number; first: boolean };
  /** Testo di ogni capitolo, per id del capitolo. */
  texts: Map<string, ChapterText>;
}

export function applyRead(inp: SyncInput): SyncOutput {
  const { doc, prevChapters, prevSnapshot, now } = inp;
  const o = outline(doc.blocks);
  const chapters = chaptersOf(o);
  const comments = assignComments(doc.blocks, o, doc.comments);
  const iso = now.toISOString();

  // capitolo di appartenenza di ogni sezione (per i commenti e le sottosezioni)
  const chapterOfSection = new Map<string, Section>();
  for (const s of o.sections) {
    let top: Section = s;
    while (top.parentKey) top = o.sections.find((x) => x.key === top.parentKey) ?? top;
    if (top.level === o.chapterLevel) chapterOfSection.set(s.key, top);
  }

  // abbinamento: stessa chiave; altrimenti, se un capitolo è sparito e uno nuovo compare nella
  // stessa posizione, è un titolo rinominato e conserva stato, obiettivi e note.
  const byKey = new Map(prevChapters.map((p) => [p.data.key, p]));
  const used = new Set<string>();
  const matched: Array<PrevChapter | null> = chapters.map((c) => {
    const p = byKey.get(c.key);
    if (p) used.add(p.id);
    return p ?? null;
  });
  const orphans = prevChapters.filter((p) => !used.has(p.id) && !p.data.missing).sort((a, b) => a.data.order - b.data.order);
  chapters.forEach((_c, i) => {
    if (matched[i]) return;
    const sameOrder = orphans.find((p) => p.data.order === i);
    if (sameOrder) { matched[i] = sameOrder; used.add(sameOrder.id); orphans.splice(orphans.indexOf(sameOrder), 1); }
  });

  const out: SyncOutput["chapters"] = [];
  const takenIds = new Set(prevChapters.map((p) => p.id));
  chapters.forEach((c, i) => {
    const prev = matched[i];
    const subs = o.sections.filter((s) => s.key !== c.key && chapterOfSection.get(s.key)?.key === c.key).map((s) => ({ key: s.key, title: s.title, level: s.level - o.chapterLevel + 1, words: s.words }));
    const cmts: ChapterComment[] = comments
      .filter((cm) => cm.sectionKey && chapterOfSection.get(cm.sectionKey)?.key === c.key)
      .map((cm) => ({ id: cm.id, author: cm.author, text: cm.text, quote: cm.quote, sectionKey: cm.sectionKey, sectionTitle: o.sections.find((s) => s.key === cm.sectionKey)?.title, date: cm.date, resolved: cm.resolved }));
    let id = prev?.id;
    if (!id) {
      id = safeId(c.key);
      let n = 2;
      while (takenIds.has(id)) id = safeId(`${c.key}-${n++}`);
      takenIds.add(id);
    }
    const base: Chapter = prev?.data ?? {
      schemaVersion: SCHEMA_VERSION, key: c.key, title: c.title, order: i, status: c.words > 0 ? "writing" : "todo", words: 0, targetWords: null,
      objectives: [], notes: "", supervisorReviewed: false, sections: [], comments: [], missing: false, updatedAt: iso,
    };
    out.push({ id, isNew: !prev, data: { ...base, schemaVersion: SCHEMA_VERSION, key: c.key, title: c.title, order: i, words: c.words, sections: subs, comments: cmts, missing: false, updatedAt: iso } });
  });
  for (const p of prevChapters) {
    if (!used.has(p.id) && !p.data.missing) out.push({ id: p.id, isNew: false, data: { ...p.data, missing: true, words: 0, comments: [], updatedAt: iso } });
  }

  // testo dei capitoli, con i commenti nello stesso ordine salvato sul capitolo
  const byChapterComments = new Map<string, DocComment[]>();
  for (const c of out) if (!c.data.missing) byChapterComments.set(c.data.key, c.data.comments.map((cm) => ({ id: cm.id, author: cm.author, text: cm.text, quote: cm.quote, blockIndex: comments.find((x) => x.id === cm.id)?.blockIndex })));
  const textsByKey = chapterTexts(doc.blocks, o, byChapterComments);
  const texts = new Map<string, ChapterText>();
  for (const c of out) { const t = textsByKey.get(c.data.key); if (t && !c.data.missing) { texts.set(c.id, t); c.data.textHash = t.hash; } }

  // impronte e differenze
  const prints = paragraphPrints(doc.blocks, o);
  const prevPrints: Print[] = prevSnapshot ? prevSnapshot.h.map((h, i) => ({ h, s: prevSnapshot.s[i] ?? null, w: prevSnapshot.w[i] ?? 0 })) : [];
  const d = diffPrints(prevPrints, prints);
  const snapshot: Snapshot = { schemaVersion: SCHEMA_VERSION, modifiedTime: inp.modifiedTime, h: prints.map((p) => p.h), s: prints.map((p) => p.s), w: prints.map((p) => p.w), at: iso };

  const activity: ActivityItem[] = [];
  const t = now.getTime();
  if (prevSnapshot) {
    // modifiche raggruppate per capitolo
    const perChapter = new Map<string, { added: number; removed: number; delta: number }>();
    for (const [skey, sd] of Object.entries(d.bySection)) {
      const ch = chapterOfSection.get(skey)?.title ?? (prevChapters.find((p) => p.data.sections.some((s) => s.key === skey) || p.data.key === skey)?.data.title) ?? "Fuori dai capitoli";
      const cur = perChapter.get(ch) ?? { added: 0, removed: 0, delta: 0 };
      cur.added += sd.added; cur.removed += sd.removed; cur.delta += sd.wordsAdded - sd.wordsRemoved;
      perChapter.set(ch, cur);
    }
    for (const [title, v] of perChapter) {
      const changed = Math.max(v.added, v.removed);
      const detail = v.added && v.removed ? `${changed} ${changed === 1 ? "paragrafo modificato" : "paragrafi modificati"}` : v.added ? `${v.added} ${v.added === 1 ? "paragrafo nuovo" : "paragrafi nuovi"}` : `${v.removed} ${v.removed === 1 ? "paragrafo rimosso" : "paragrafi rimossi"}`;
      activity.push({ kind: "edit", title, detail, delta: v.delta || undefined, at: t });
    }
    const prevIds = new Set(prevChapters.flatMap((p) => p.data.comments.map((c) => c.id)));
    for (const c of comments.filter((c) => !prevIds.has(c.id))) {
      activity.push({ kind: "comment", title: `Nuovo commento di ${c.author}`, detail: (o.sections.find((s) => s.key === c.sectionKey)?.title ?? "") || c.text.slice(0, 80), at: t });
    }
  }

  const byChapter: Record<string, number> = {};
  for (const c of chapters) byChapter[c.key] = c.words;
  return {
    chapters: out,
    snapshot,
    historyDay: { total: o.totalWords, byChapter },
    activity,
    stats: { chapters: chapters.length, words: o.totalWords, comments: comments.length, added: d.added, removed: d.removed, first: !prevSnapshot },
    texts,
  };
}
