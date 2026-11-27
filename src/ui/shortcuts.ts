import { allCommands } from "./commands";
import { openPalette, isPaletteOpen } from "./palette";

/**
 * Scorciatoie: Ctrl/⌘+K apre la palette; sequenze di due tasti (es. G poi O) per i comandi che le
 * dichiarano. Ignorate mentre si scrive in un campo.
 */
export function installShortcuts(): void {
  let pending: string | null = null;
  let timer = 0;
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openPalette();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.length === 1) {
      const k = e.key.toUpperCase();
      const c = allCommands().find((c) => c.keys && c.keys.length === 2 && c.keys[0] === "Mod" && c.keys[1] === k);
      if (c) { e.preventDefault(); void c.run(); return; }
    }
    if (isPaletteOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector(".scrim")) return;
    const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    const cmds = allCommands().filter((c) => c.keys && !c.keys.includes("Mod"));
    if (pending) {
      const c = cmds.find((c) => c.keys!.length === 2 && c.keys![0] === pending && c.keys![1] === key);
      pending = null;
      clearTimeout(timer);
      if (c) { e.preventDefault(); void c.run(); }
      return;
    }
    const single = cmds.find((c) => c.keys!.length === 1 && c.keys![0] === key);
    if (single) { e.preventDefault(); void single.run(); return; }
    if (cmds.some((c) => c.keys!.length === 2 && c.keys![0] === key)) {
      pending = key;
      timer = window.setTimeout(() => (pending = null), 900);
    }
  });
}
