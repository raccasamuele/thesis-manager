/** Utilità di testo pure: conteggio parole, normalizzazione, impronte. */

/** Parole: sequenze di lettere o cifre, con apostrofi e trattini interni ("dell'impianto", "CO2-eq"). */
export function countWords(s: string): number {
  return (String(s).match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu) || []).length;
}

/** Spazi compressi e bordi tolti: due paragrafi uguali a meno di spazi hanno la stessa impronta. */
export function normalizeParagraph(s: string): string {
  return String(s).replace(/\s+/g, " ").trim();
}

/** Hash cyrb53 (53 bit) in esadecimale a 14 cifre. Veloce, stabile, non crittografico. */
export function cyrb53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Chiave leggibile e stabile per un titolo: minuscole, senza accenti né numerazione iniziale. */
export function slug(s: string): string {
  return String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/^\s*(capitolo|chapter|cap\.?)\s+/i, "")
    .replace(/^\s*[\divxlc]+(\.\d+)*[.)]?\s+/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "sezione";
}
