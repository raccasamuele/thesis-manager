import { h, clear } from "./dom";
import { icon } from "../icons";
import { allCommands, score, keyLabel, type Command } from "./commands";
import { kbd } from "./widgets";

let open = false;

/** Palette dei comandi: Ctrl/⌘+K. Frecce per scegliere, Invio per eseguire, Esc per chiudere. */
export function openPalette(): void {
  if (open) return;
  open = true;
  const previous = document.activeElement as HTMLElement | null;
  const input = h("input", { type: "text", id: "palette-input", placeholder: "Cerca un comando, un capitolo, un'attività…", autocomplete: "off", spellcheck: false, role: "combobox", "aria-expanded": "true", "aria-controls": "palette-list", "aria-autocomplete": "list" });
  const list = h("ul", { class: "palette-list", id: "palette-list", role: "listbox", "aria-label": "Comandi" });
  let items: Command[] = [];
  let sel = 0;

  const close = () => {
    open = false;
    scrim.remove();
    document.removeEventListener("keydown", onKey, true);
    previous?.focus?.();
  };
  const exec = (c: Command | undefined) => {
    if (!c) return;
    close();
    void c.run();
  };
  const render = () => {
    const q = input.value.trim();
    items = allCommands()
      .map((c) => ({ c, s: score(q, `${c.label} ${c.keywords ?? ""} ${c.group}`) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => (q ? b.s - a.s : 0))
      .map((x) => x.c);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    clear(list);
    if (!items.length) {
      list.append(h("li", { class: "palette-group hint", text: "Nessun comando trovato." }));
      return;
    }
    let lastGroup = "";
    items.forEach((c, i) => {
      if (!q && c.group !== lastGroup) {
        lastGroup = c.group;
        list.append(h("li", { class: "palette-group eyebrow", role: "presentation", text: c.group }));
      }
      const li = h(
        "li",
        { class: "palette-item", role: "option", id: `pal-${i}`, "aria-selected": String(i === sel), onmousemove: () => { if (sel !== i) { sel = i; mark(); } }, onclick: () => exec(c) },
        icon(c.icon ?? "chevron-right"),
        h("span", { class: "label", text: c.label }),
        c.keys ? h("span", { style: "display:flex;gap:3px" }, c.keys.map((k) => kbd(keyLabel(k)))) : null,
      );
      list.append(li);
    });
    mark();
  };
  const mark = () => {
    list.querySelectorAll<HTMLElement>(".palette-item").forEach((el, i) => el.setAttribute("aria-selected", String(i === sel)));
    input.setAttribute("aria-activedescendant", `pal-${sel}`);
    list.querySelector<HTMLElement>(`#pal-${sel}`)?.scrollIntoView({ block: "nearest" });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); mark(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); mark(); }
    else if (e.key === "Enter") { e.preventDefault(); exec(items[sel]); }
  };
  input.addEventListener("input", () => { sel = 0; render(); });

  const dialog = h(
    "div",
    { class: "dialog", role: "dialog", "aria-modal": "true", "aria-label": "Palette dei comandi" },
    h("div", { class: "palette-input" }, icon("search", "icon-lg"), input, kbd("Esc")),
    list,
    h("div", { class: "palette-foot" }, h("span", null, kbd("↑"), kbd("↓"), "scegli"), h("span", null, kbd("↵"), "esegui"), h("span", null, kbd("Esc"), "chiudi")),
  );
  const scrim = h("div", { class: "scrim", onclick: (e: MouseEvent) => { if (e.target === scrim) close(); } }, dialog);
  document.body.append(scrim);
  document.addEventListener("keydown", onKey, true);
  render();
  input.focus();
}

export function isPaletteOpen(): boolean {
  return open;
}
