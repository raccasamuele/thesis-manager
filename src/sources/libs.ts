/**
 * Librerie esterne caricate da cdnjs solo quando servono (mai incluse nel file dell'app).
 * Gli indirizzi sono quelli dichiarati nel manifest `thesis-manager-manifest`.
 */
import type { DocxDeps, ZipLike } from "../core/docx";

export const LIBS = {
  jszip: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
} as const;

const loading = new Map<string, Promise<void>>();

export function loadScript(src: string): Promise<void> {
  let p = loading.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { loading.delete(src); reject(new Error("Libreria non raggiungibile: " + src)); };
      document.head.append(s);
    });
    loading.set(src, p);
  }
  return p;
}

type JSZipCtor = { loadAsync(data: ArrayBuffer | Uint8Array): Promise<ZipLike> };

/** Dipendenze del lettore .docx nel browser: JSZip da cdnjs e DOMParser. */
export async function browserDocxDeps(): Promise<DocxDeps> {
  await loadScript(LIBS.jszip);
  const JSZip = (window as unknown as { JSZip?: JSZipCtor }).JSZip;
  if (!JSZip) throw new Error("JSZip non disponibile.");
  return {
    loadZip: (data) => JSZip.loadAsync(data),
    parseXml: (xml) => new DOMParser().parseFromString(xml, "application/xml"),
  };
}
