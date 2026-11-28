import { h, clear } from "./dom";
import { icon, hasIcon } from "../icons";
import { kbd, button } from "./widgets";
import { keyLabel } from "./commands";
import { openPalette } from "./palette";
import appIconSvg from "../icons/app-icon.svg?raw";

export type Route = "home" | "tesi" | "fonti" | "revisione" | "relatore" | "dati" | "discussione" | "piano" | "avvio" | "impostazioni";
export const ROUTES: Array<{ id: Route; label: string; icon: string; keys: [string, string] }> = [
  { id: "home", label: "Home", icon: "home", keys: ["G", "H"] },
  { id: "tesi", label: "Tesi", icon: "thesis", keys: ["G", "T"] },
  { id: "fonti", label: "Fonti", icon: "sources", keys: ["G", "F"] },
  { id: "revisione", label: "Revisione", icon: "review", keys: ["G", "R"] },
  { id: "relatore", label: "Relatore", icon: "supervisor", keys: ["G", "L"] },
  { id: "dati", label: "Dati tecnici", icon: "table", keys: ["G", "D"] },
  { id: "discussione", label: "Discussione", icon: "target", keys: ["G", "C"] },
  { id: "piano", label: "Piano", icon: "plan", keys: ["G", "P"] },
];

export interface Shell {
  root: HTMLElement;
  content: HTMLElement;
  setRoute(r: Route): void;
  setHeader(title: string, sub?: string, actions?: Node[]): void;
  setSync(state: { tone: "ok" | "warn" | "crit" | "idle"; text: string }): void;
  setProjectName(name: string): void;
}

export function createShell(opts: { onNavigate: (r: Route) => void; onToggleTheme: () => void }): Shell {
  const navItems = new Map<Route, HTMLElement>();
  const navLink = (id: Route, label: string, ic: string, keys?: string[]) => {
    const a = h("a", { class: "nav-item", href: `#${id}`, onclick: (e: MouseEvent) => { e.preventDefault(); opts.onNavigate(id); app.classList.remove("nav-open"); } }, icon(ic), h("span", { class: "label", text: label }), keys ? h("span", { style: "display:flex;gap:2px" }, keys.map((k) => kbd(k))) : null);
    navItems.set(id, a);
    return a;
  };
  const brandMark = h("span", { class: "brand-mark", "aria-hidden": "true" });
  brandMark.innerHTML = appIconSvg; // file statico del repository
  const projectName = h("span", { class: "brand-name", text: "Thesis Manager" });
  const syncDot = h("span", { class: "dot" });
  const syncText = h("span", { text: "Non ancora sincronizzato" });

  const sidebar = h(
    "aside",
    { class: "sidebar", "aria-label": "Navigazione" },
    h("div", { class: "brand" }, brandMark, projectName),
    h("button", { class: "search-trigger", type: "button", onclick: () => openPalette() }, icon("search"), h("span", { class: "label", text: "Cerca o esegui…" }), h("span", { style: "display:flex;gap:2px" }, kbd(keyLabel("Mod")), kbd("K"))),
    h("nav", { class: "nav" }, ROUTES.map((r) => navLink(r.id, r.label, r.icon, r.keys))),
    h(
      "div",
      { class: "sidebar-foot" },
      h("nav", { class: "nav" }, navLink("impostazioni", "Impostazioni", hasIcon("settings") ? "settings" : "menu")),
      h("div", { class: "sync-status", role: "status" }, syncDot, syncText),
    ),
  );

  const title = h("h1", { text: "" });
  const sub = h("span", { class: "sub" });
  const actions = h("div", { class: "topbar-actions" });
  const topbar = h(
    "header",
    { class: "topbar" },
    button({ label: "Apri il menu", icon: "menu", kind: "ghost", iconOnly: true, onClick: () => app.classList.toggle("nav-open") }),
    h("div", { class: "crumbs" }, title, sub),
    actions,
    button({ label: "Cambia tema", icon: "moon", kind: "ghost", iconOnly: true, onClick: opts.onToggleTheme }),
  );
  topbar.firstElementChild!.classList.add("menu-btn");
  const content = h("main", { class: "content", id: "content", tabindex: "-1" });
  const app = h("div", { class: "app" }, sidebar, h("div", { class: "main" }, topbar, content), h("div", { class: "nav-scrim", hidden: true }));
  const scrim = app.lastElementChild as HTMLElement;
  scrim.addEventListener("click", () => app.classList.remove("nav-open"));
  new MutationObserver(() => (scrim.hidden = !app.classList.contains("nav-open"))).observe(app, { attributes: true, attributeFilter: ["class"] });

  return {
    root: app,
    content,
    setRoute(r) {
      for (const [id, el] of navItems) {
        if (id === r) el.setAttribute("aria-current", "page");
        else el.removeAttribute("aria-current");
      }
    },
    setHeader(t, s, acts) {
      title.textContent = t;
      sub.textContent = s ?? "";
      clear(actions);
      if (acts) actions.append(...acts);
    },
    setSync(st) {
      syncDot.className = "dot " + (st.tone === "idle" ? "" : st.tone) + (st.tone === "ok" ? " live" : "");
      syncText.textContent = st.text;
    },
    setProjectName(name) {
      projectName.textContent = name || "Thesis Manager";
    },
  };
}
