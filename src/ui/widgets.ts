import { h } from "./dom";
import { icon } from "../icons";

/** Anello di avanzamento (0–1). */
export function ring(value: number, label?: string, size = 64, stroke = 6): HTMLElement {
  const v = Math.max(0, Math.min(1, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("aria-hidden", "true");
  for (const [cls, dash] of [["track", 0], ["value", c * (1 - v)]] as const) {
    const circle = document.createElementNS(NS, "circle");
    circle.setAttribute("class", cls);
    circle.setAttribute("cx", String(size / 2));
    circle.setAttribute("cy", String(size / 2));
    circle.setAttribute("r", String(r));
    circle.setAttribute("fill", "none");
    circle.setAttribute("stroke-width", String(stroke));
    if (cls === "value") {
      circle.setAttribute("stroke-linecap", "round");
      circle.setAttribute("stroke-dasharray", String(c));
      circle.setAttribute("stroke-dashoffset", String(dash));
    }
    svg.appendChild(circle);
  }
  const pct = Math.round(v * 100);
  return h(
    "div",
    { class: "ring", role: "img", "aria-label": `${label ?? "Avanzamento"}: ${pct}%`, style: `--size:${size}px` },
    svg,
    h("span", { class: "ring-label", text: `${pct}%` }),
  );
}

export function bar(value: number, ok = false): HTMLElement {
  const v = Math.max(0, Math.min(1, value));
  return h("div", { class: "bar" + (ok ? " ok" : ""), "aria-hidden": "true" }, h("span", { style: `width:${(v * 100).toFixed(1)}%` }));
}

export type PillTone = "idle" | "ok" | "warn" | "crit" | "info" | "brand" | "draft" | "progress";
export function pill(text: string, tone: PillTone = "idle"): HTMLElement {
  return h("span", { class: `pill pill-${tone}`, text });
}

export function prio(level: 0 | 1 | 2 | 3): HTMLElement {
  const labels = ["Nessuna priorità", "Priorità bassa", "Priorità media", "Priorità alta"];
  return h("span", { class: "prio", dataset: { level: String(level) }, role: "img", "aria-label": labels[level] }, h("i"), h("i"), h("i"));
}

export function kbd(...keys: string[]): HTMLElement {
  return h("span", { class: "kbd", "aria-hidden": "true" }, keys.join(""));
}

export function chip(text: string, iconName?: string): HTMLElement {
  return h("span", { class: "chip", title: text }, iconName ? icon(iconName) : null, text);
}

export function panel(opts: { title: string; count?: string | number; icon?: string; actions?: Node[]; body: Node | Node[]; flush?: boolean; id?: string; cls?: string }): HTMLElement {
  return h(
    "section",
    { class: "panel" + (opts.cls ? " " + opts.cls : ""), id: opts.id, "aria-label": opts.title },
    h(
      "header",
      { class: "panel-head" },
      h("h2", { class: "panel-title" }, opts.icon ? icon(opts.icon) : null, opts.title, opts.count != null ? h("span", { class: "count", text: String(opts.count) }) : null),
      h("span", { class: "spacer" }),
      opts.actions ?? [],
    ),
    h("div", { class: "panel-body" + (opts.flush ? " flush" : "") }, opts.body),
  );
}

export function empty(opts: { icon: string; title: string; text: string; action?: Node }): HTMLElement {
  return h(
    "div",
    { class: "empty" },
    h("div", { class: "empty-figure" }, icon(opts.icon, "icon-lg")),
    h("div", null, h("p", { class: "empty-title", text: opts.title }), h("p", { class: "empty-text", text: opts.text })),
    opts.action ?? null,
  );
}

export function skeletonRows(n: number): HTMLElement {
  const ul = h("ul", { class: "rows", "aria-busy": "true", "aria-label": "Caricamento" });
  for (let i = 0; i < n; i++) {
    ul.append(
      h("li", { class: "row" },
        h("span", { class: "skel", style: "width:16px;height:16px;border-radius:50%" }),
        h("div", { class: "row-main" }, h("span", { class: "skel", style: `width:${55 + ((i * 17) % 35)}%` }), h("span", { class: "skel", style: "width:30%;height:9px;margin-top:6px" })),
      ),
    );
  }
  return ul;
}

export function button(opts: { label: string; icon?: string; kind?: "primary" | "ghost" | "default"; size?: "sm"; onClick?: (e: MouseEvent) => void; kbd?: string[]; title?: string; iconOnly?: boolean; id?: string; wideLabel?: boolean }): HTMLButtonElement {
  const cls = ["btn", opts.kind && opts.kind !== "default" ? `btn-${opts.kind}` : "", opts.size ? `btn-${opts.size}` : "", opts.iconOnly ? "btn-icon" : ""].filter(Boolean).join(" ");
  return h(
    "button",
    { class: cls, type: "button", onclick: opts.onClick, title: opts.title ?? (opts.iconOnly ? opts.label : undefined), "aria-label": opts.iconOnly ? opts.label : undefined, id: opts.id },
    opts.icon ? icon(opts.icon) : null,
    opts.iconOnly ? null : h("span", { class: opts.wideLabel ? "label-wide" : undefined, text: opts.label }),
    opts.kbd ? kbd(...opts.kbd) : null,
  );
}
