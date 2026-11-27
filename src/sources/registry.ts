/**
 * Registri bibliografici (OpenAlex, Crossref) letti con il browser integrato dell'app desktop
 * (`host:claude_browser`, PLAN §4 T07). Solo lettura di API pubbliche; nessun dato dell'utente
 * viene inviato oltre al testo della ricerca o al DOI.
 */
import { cap, explainMcp } from "../runtime/caps";
import { resultText } from "../runtime/mcpResult";
import { parseCrossref, parseOpenAlexList, openalexSearchUrl, crossrefUrl, normalizeDoi, type RegistryMeta } from "../core/sources";

export const BROWSER = "host:claude_browser";

export class RegistryError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

async function browser(tool: string, input: Record<string, unknown>) {
  const mcp = await cap("mcp");
  if (!mcp) throw new RegistryError("not_granted", "I connettori non sono disponibili in questa vista.");
  try {
    return (await mcp.callTool(BROWSER, tool, input)) as Parameters<typeof resultText>[0];
  } catch (e) {
    const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "error";
    throw new RegistryError(code, explainMcp(e, BROWSER));
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cache = new Map<string, unknown>();
let queue: Promise<unknown> = Promise.resolve();

/** Una richiesta alla volta: il browser integrato ha una sola scheda. */
export function fetchJson(url: string): Promise<unknown> {
  if (cache.has(url)) return Promise.resolve(cache.get(url));
  const run = async () => {
    await browser("navigate", { url });
    for (let attempt = 0; attempt < 3; attempt++) {
      const t = resultText(await browser("get_page_text", { max_chars: 200000 }));
      const i = t.indexOf("{");
      const j = t.lastIndexOf("}");
      if (i >= 0 && j > i) {
        try { const v = JSON.parse(t.slice(i, j + 1)); cache.set(url, v); return v; } catch { /* pagina non ancora completa */ }
      }
      if (/not found|resource not found/i.test(t)) throw new RegistryError("not_found", "Il registro non conosce questo identificativo.");
      await sleep(1200);
    }
    throw new RegistryError("bad_page", "Il registro non ha restituito dati leggibili. Riprova tra poco.");
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

export async function searchOpenAlex(query: string, opts: { perPage?: number; fromYear?: number | null } = {}): Promise<{ total: number; results: RegistryMeta[] }> {
  return parseOpenAlexList(await fetchJson(openalexSearchUrl(query, opts)));
}

export async function crossrefByDoi(doi: string): Promise<RegistryMeta> {
  const d = normalizeDoi(doi);
  if (!d) throw new RegistryError("bad_doi", "Il DOI non sembra valido (forma attesa: 10.xxxx/…).");
  const m = parseCrossref(await fetchJson(crossrefUrl(d)));
  if (!m) throw new RegistryError("not_found", "Crossref non ha trovato questo DOI.");
  return m;
}

/** Il browser integrato c'è solo nell'app desktop di Claude. */
export async function registryAvailable(): Promise<boolean> {
  const [mcp, desktop] = await Promise.all([cap("mcp"), cap("desktop")]);
  return !!mcp && !!desktop?.app;
}
