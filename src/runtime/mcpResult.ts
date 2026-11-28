/**
 * Lettura tollerante dei risultati dei connettori (PLAN §4: le forme possono cambiare).
 * Funzioni pure, portate dallo spike.
 */
type Result = { payload?: unknown; content?: Array<{ type: string; text?: string; [k: string]: unknown }> } | null | undefined;

export function resultText(r: Result): string {
  if (r == null) return "";
  const p = r.payload;
  if (typeof p === "string") return p;
  if (p && typeof p === "object") {
    for (const k of ["fileContent", "content", "text", "markdown", "body"]) {
      const v = (p as Record<string, unknown>)[k];
      if (typeof v === "string" && v !== "(file sent separately)") return v;
    }
  }
  if (Array.isArray(r.content)) {
    const t = r.content.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n");
    if (t) return t;
  }
  return longestString(p);
}

export function longestString(o: unknown, depth = 0): string {
  if (o == null || depth > 6) return "";
  if (typeof o === "string") return o;
  let best = "";
  if (typeof o === "object") for (const v of Object.values(o as Record<string, unknown>)) {
    const s = longestString(v, depth + 1);
    if (s.length > best.length) best = s;
  }
  return best;
}

/** Il file scaricato arriva come blocco risorsa: si cerca la stringa base64 più lunga. */
export function resultBase64(r: Result): string | null {
  const cand: string[] = [];
  const walk = (o: unknown, d: number) => {
    if (o == null || d > 6) return;
    if (typeof o === "string") {
      if (o.length > 64 && /^[A-Za-z0-9+/=\s]+$/.test(o.slice(0, 2000))) cand.push(o);
      return;
    }
    if (typeof o === "object") for (const v of Object.values(o as Record<string, unknown>)) walk(v, d + 1);
  };
  if (r) { walk(r.payload, 0); walk(r.content, 0); }
  cand.sort((a, b) => b.length - a.length);
  return cand[0] ?? null;
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface DriveFile {
  id: string;
  title: string;
  mimeType: string;
  modifiedTime: string | null;
  parentId: string | null;
  viewUrl: string | null;
}

export function filesOf(r: Result): DriveFile[] {
  const p = (r?.payload ?? null) as { files?: unknown[] } | null;
  const arr = Array.isArray(p?.files) ? p!.files : Array.isArray(p) ? (p as unknown[]) : [];
  return arr
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object" && typeof (f as { id?: unknown }).id === "string")
    .map((f) => ({
      id: String(f.id),
      title: String(f.title ?? f.name ?? "Senza titolo"),
      mimeType: String(f.mimeType ?? ""),
      modifiedTime: typeof f.modifiedTime === "string" ? f.modifiedTime : null,
      parentId: typeof f.parentId === "string" ? f.parentId : null,
      viewUrl: typeof f.viewUrl === "string" && f.viewUrl.startsWith("https://") ? f.viewUrl : null,
    }));
}

export function fileOf(r: Result): DriveFile | null {
  const p = r?.payload;
  if (p && typeof p === "object" && typeof (p as { id?: unknown }).id === "string") return filesOf({ payload: { files: [p] } })[0];
  return null;
}
