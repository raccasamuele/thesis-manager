/** Tema: "system" segue il sistema; "light"/"dark" impostano data-theme sulla radice. */
export type ThemePref = "system" | "light" | "dark";
const KEY = "tm.theme";

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch { /* archiviazione non disponibile */ }
  return "system";
}

export function applyTheme(pref: ThemePref): void {
  const root = document.documentElement;
  if (pref === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", pref);
  try { localStorage.setItem(KEY, pref); } catch { /* ignora */ }
}

export function effectiveTheme(): "light" | "dark" {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Alterna chiaro/scuro partendo dal tema effettivo. */
export function toggleTheme(): void {
  applyTheme(effectiveTheme() === "dark" ? "light" : "dark");
}
