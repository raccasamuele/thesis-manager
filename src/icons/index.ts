/**
 * Set di icone generato con Codex (vedi design/ICONS.md). Ogni SVG usa currentColor:
 * la dimensione la decide il contenitore (.icon = 16 px, .icon-lg = 20 px).
 */
const files = import.meta.glob("./svg/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const registry: Record<string, string> = {};
for (const [path, svg] of Object.entries(files)) {
  const name = path.slice(path.lastIndexOf("/") + 1, -4);
  registry[name] = svg;
}

export type IconName = string;

/** Restituisce uno span.icon con l'SVG (decorativo: aria-hidden). */
export function icon(name: IconName, cls = ""): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "icon" + (cls ? " " + cls : "");
  span.setAttribute("aria-hidden", "true");
  const svg = registry[name];
  if (svg) span.innerHTML = svg; // SVG statici del repository, non dati esterni
  return span;
}

export function hasIcon(name: string): boolean {
  return name in registry;
}

export function iconNames(): string[] {
  return Object.keys(registry).sort();
}
