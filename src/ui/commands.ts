/** Registro dei comandi: alimenta la palette (Ctrl+K) e le scorciatoie. */
export interface Command {
  id: string;
  label: string;
  group: "Vai a" | "Azioni" | "Aspetto" | "Capitoli" | "Fonti" | "Attività";
  icon?: string;
  /** Scorciatoia mostrata e gestita, es. ["G", "O"] (sequenza) o ["Mod", "K"]. */
  keys?: string[];
  keywords?: string;
  enabled?: () => boolean;
  run: () => void | Promise<void>;
}

const commands = new Map<string, Command>();

export function register(...cmds: Command[]): void {
  for (const c of cmds) commands.set(c.id, c);
}
export function unregisterGroup(group: Command["group"]): void {
  for (const [id, c] of commands) if (c.group === group) commands.delete(id);
}
export function allCommands(): Command[] {
  return [...commands.values()].filter((c) => !c.enabled || c.enabled());
}
export function runCommand(id: string): void {
  const c = commands.get(id);
  if (c && (!c.enabled || c.enabled())) void c.run();
}

/** Punteggio di somiglianza semplice: sottosequenza, con bonus per inizio parola. */
export function score(query: string, text: string): number {
  const q = normalize(query);
  if (!q) return 1;
  const t = normalize(text);
  if (t.includes(q)) return 100 - t.indexOf(q) + (t.startsWith(q) ? 50 : 0);
  let ti = 0;
  let s = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return 0;
    s += found === ti ? 3 : 1;
    if (found === 0 || t[found - 1] === " ") s += 2;
    ti = found + 1;
  }
  return s;
}

export function normalize(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export function keyLabel(k: string): string {
  if (k === "Mod") return isMac ? "⌘" : "Ctrl";
  if (k === "Shift") return "⇧";
  if (k === "Enter") return "↵";
  return k;
}
