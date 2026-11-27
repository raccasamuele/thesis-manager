import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/app.css";
import { h, clear } from "./ui/dom";
import { createShell, ROUTES, type Route } from "./ui/shell";
import { register } from "./ui/commands";
import { installShortcuts } from "./ui/shortcuts";
import { applyTheme, getThemePref, toggleTheme } from "./ui/theme";
import { toast } from "./ui/toast";
import { button, empty } from "./ui/widgets";
import { icon } from "./icons";
import { renderToday } from "./views/today";
import { demoToday, demoSuggestion } from "./views/demo";
import { fmtWeekday, fmtDayLong } from "./core/format";

applyTheme(getThemePref());

const shell = createShell({ onNavigate: (r) => go(r), onToggleTheme: toggleTheme });
document.getElementById("app")!.replaceWith(shell.root);
shell.setSync({ tone: "ok", text: "Sincronizzato 2 h fa" });
shell.setProjectName("Comunità energetiche");

function go(r: Route) {
  if (location.hash !== `#${r}`) history.replaceState(null, "", `#${r}`);
  render(r);
}

function render(r: Route) {
  shell.setRoute(r);
  const c = shell.content;
  clear(c);
  c.style.animation = "none";
  void c.offsetWidth;
  c.style.animation = "";
  const now = new Date();
  if (r === "home") {
    shell.setHeader("Home", `${fmtWeekday(now)} ${fmtDayLong(now)}`, [
      button({ label: "Sincronizza", icon: "sync", size: "sm", wideLabel: true, onClick: () => toast("Sincronizzazione non disponibile nell'anteprima.", "info") }),
    ]);
    c.append(h("div", { class: "demo-banner" }, icon("info"), h("span", { text: "Anteprima con dati di esempio: nessun dato reale è letto o salvato." })));
    const body = h("div", { style: "display:flex;flex-direction:column;gap:inherit" });
    c.append(body);
    renderToday(body, demoToday(now), {
      onSuggest: () => new Promise((res) => setTimeout(() => res(demoSuggestion()), 1400)),
      onToggleTask: (_id, done) => toast(done ? "Attività completata" : "Attività riaperta", "ok"),
      onOpenChapter: () => go("tesi"),
      onAddTask: () => go("piano"),
    });
  } else {
    const meta = ROUTES.find((x) => x.id === r);
    shell.setHeader(meta?.label ?? "Impostazioni");
    c.append(h("section", { class: "panel" }, empty({ icon: meta?.icon ?? "settings", title: "In costruzione", text: "Questa sezione arriva nei prossimi passi della fase F1." })));
  }
}

register(
  ...ROUTES.map((r) => ({ id: `go.${r.id}`, label: `Vai a ${r.label}`, group: "Vai a" as const, icon: r.icon, keys: r.keys, run: () => go(r.id) })),
  { id: "go.impostazioni", label: "Vai a Impostazioni", group: "Vai a", icon: "settings", keys: ["G", "I"], run: () => go("impostazioni") },
  { id: "task.new", label: "Nuova attività", group: "Azioni", icon: "plus", keys: ["N"], run: () => go("piano") },
  { id: "sync", label: "Sincronizza ora", group: "Azioni", icon: "sync", keys: ["S"], run: () => toast("Sincronizzazione non disponibile nell'anteprima.", "info") },
  { id: "suggest", label: "Suggerisci le priorità di oggi", group: "Azioni", icon: "compass", run: () => { go("home"); setTimeout(() => (document.querySelector(".suggestion .btn-primary") as HTMLButtonElement | null)?.click(), 50); } },
  { id: "theme", label: "Cambia tema chiaro/scuro", group: "Aspetto", icon: "moon", keys: ["Mod", "J"], keywords: "scuro chiaro dark light", run: toggleTheme },
);
installShortcuts();

const initial = (location.hash.slice(1) as Route) || "home";
go(["home", "tesi", "piano", "impostazioni"].includes(initial) ? initial : "home");
