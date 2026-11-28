/**
 * Accesso alle capability del runtime. Ogni capability può mancare (PLAN §2.7): `use()` restituisce
 * null e la sezione che ne dipende lo dice, il resto continua. Lo stato serve alla Diagnostica.
 */
export type CapName = "db" | "user" | "mcp" | "sample" | "desktop" | "downloads" | "dictation" | "tts";

/** Dettatura e voce (solo ciò che usa la preparazione della discussione). */
export interface Dictation { start(): Promise<void>; stop(): Promise<void>; onPartial(fn: (e: { text: string }) => void): unknown; onFinal(fn: (e: { text: string }) => void): unknown; onState(fn: (e: { state: string; reason?: string }) => void): unknown }
export interface Tts { speak(text: string, opts?: { voice?: string; rate?: number }): Promise<void>; stop(): void }
export type CapState = "pending" | "ready" | "missing";

type Map_ = {
  db: ClaudeCapabilityMap["db"];
  user: ClaudeCapabilityMap["user"];
  mcp: ClaudeCapabilityMap["mcp"];
  sample: ClaudeCapabilityMap["sample"];
  desktop: ClaudeCapabilityMap["desktop"];
  downloads: ClaudeCapabilityMap["downloads"];
  dictation: Dictation;
  tts: Tts;
};

const cache = new Map<CapName, Promise<unknown>>();
const states = new Map<CapName, CapState>();
const listeners = new Set<() => void>();

export function hasRuntime(): boolean {
  return typeof window !== "undefined" && !!window.claude && typeof window.claude.use === "function";
}

export function cap<K extends CapName>(name: K): Promise<Map_[K] | null> {
  let p = cache.get(name) as Promise<Map_[K] | null> | undefined;
  if (!p) {
    states.set(name, "pending");
    p = (async () => {
      if (!hasRuntime()) return null;
      try {
        return ((await window.claude.use(name as never)) as Map_[K] | null) ?? null;
      } catch {
        return null;
      }
    })().then((v) => {
      states.set(name, v ? "ready" : "missing");
      listeners.forEach((l) => l());
      return v;
    });
    cache.set(name, p);
  }
  return p;
}

export function capState(name: CapName): CapState {
  return states.get(name) ?? "pending";
}

export function onCapsChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export const ALL_CAPS: CapName[] = ["db", "user", "mcp", "sample", "desktop", "downloads", "dictation", "tts"];

export const CAP_INFO: Record<CapName, { label: string; icon: string; needed: string }> = {
  db: { label: "Database dell'app", icon: "database", needed: "Senza database i dati restano solo finché la finestra è aperta." },
  user: { label: "Identità", icon: "user", needed: "Serve per l'area privata dei tuoi dati (data/users/<id>)." },
  mcp: { label: "Connettori", icon: "plug", needed: "Google Drive (lettura della tesi, backup) e il browser integrato." },
  sample: { label: "Claude", icon: "chat", needed: "Priorità del giorno, schede delle fonti, domande alla biblioteca, proposta di indice, revisione, assistente e scrittura assistita." },
  desktop: { label: "App desktop", icon: "monitor", needed: "Cartella sul computer e installazione come app: solo nell'app desktop di Claude." },
  downloads: { label: "Download", icon: "download", needed: "Per salvare il backup sul computer." },
  dictation: { label: "Dettatura", icon: "chat", needed: "Per rispondere a voce alle domande di prova della discussione (Chrome, Edge o app desktop)." },
  tts: { label: "Voce", icon: "chat", needed: "Per sentire le domande della commissione lette ad alta voce." },
};

/** Messaggi d'errore leggibili per le chiamate ai connettori (dallo spike). */
export function explainMcp(e: unknown, server?: string): string {
  const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
  const hints: Record<string, string> = {
    server_not_connected: server === "host:claude_browser" ? "Il browser integrato risponde solo aprendo l'app dall'app desktop di Claude." : "Collega Google Drive in claude.ai → Impostazioni → Connettori, poi ricarica.",
    server_not_found: "Collega Google Drive in claude.ai → Impostazioni → Connettori, poi ricarica.",
    needs_reauth: "Ricollega Google Drive in claude.ai → Impostazioni → Connettori.",
    not_in_manifest: "Accesso non consentito: il consenso è stato rifiutato o lo strumento non è dichiarato.",
    consent_required: "Serve il tuo consenso: riprova e premi Consenti.",
    approval_required: "Serve la tua approvazione: riprova e premi Consenti.",
    not_granted: "Funzione non autorizzata in questa vista.",
    rate_limited: "Troppe richieste o limite d'uso raggiunto: riprova più tardi.",
    server_unavailable: "Il connettore non risponde in questo momento: riprova tra poco.",
    upstream_error: "Il servizio ha risposto con un errore: riprova tra poco.",
    blocked_by_policy: "La tua organizzazione non consente questo strumento.",
    cancelled: "Operazione annullata.",
    tool_error: "Lo strumento ha risposto con un errore.",
    bad_request: "Richiesta non valida.",
  };
  return hints[code] ?? "Il connettore non ha risposto. Riprova tra poco.";
}
