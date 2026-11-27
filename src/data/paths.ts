/**
 * Percorsi del database (PLAN §5). Tutto sotto `data/users/<id>/`, l'area privata di chi usa l'app.
 * `data/users/<id>` è una collezione: i documenti hanno un numero pari di segmenti.
 */
export function paths(uid: string) {
  const root = `data/users/${uid}`;
  const project = `${root}/project`;
  return {
    root,
    project,
    settings: `${root}/settings`,
    chapters: `${project}/chapters`,
    chapter: (id: string) => `${project}/chapters/${id}`,
    chapterText: (id: string) => `${project}/chapterText/${id}`,
    materials: `${project}/materials`,
    material: (id: string) => `${project}/materials/${id}`,
    sources: `${project}/sources`,
    source: (id: string) => `${project}/sources/${id}`,
    sourcePages: (id: string, n: number) => `${project}/sourcePages/${id}-${n}`,
    aiLog: (month: string) => `${project}/aiLog/${month}`,
    start: `${project}/meta/start`,
    tasks: `${project}/tasks`,
    task: (id: string) => `${project}/tasks/${id}`,
    snapshot: (fileKey: string) => `${project}/snapshots/${safeId(fileKey)}`,
    history: (year: number) => `${project}/history/${year}`,
    activity: `${project}/meta/activity`,
    sync: `${project}/meta/sync`,
    suggestion: `${project}/meta/suggestion`,
  };
}
export type Paths = ReturnType<typeof paths>;

/** Segmento valido per il database: lettere, cifre e _ - . ~ : @ + (massimo 200 byte). */
export function safeId(s: string): string {
  const v = String(s).replace(/[^A-Za-z0-9_\-.~:@+]/g, "_").slice(0, 180);
  return v === "." || v === ".." || !v ? "_" : v;
}
