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

/**
 * Glifo di stato del capitolo, disegnato in codice: un cerchio che si riempie con l'avanzare del
 * lavoro (tratteggiato → spicchi → pieno con spunta). Forma e colore insieme, senza fondo colorato.
 */
import type { ChapterStatus } from "../core/progress";
const STATUS_GLYPH: Record<ChapterStatus, { fill: number; tone: string; dashed?: boolean; check?: boolean }> = {
  todo: { fill: 0, tone: "var(--fg-4)", dashed: true },
  draft: { fill: 0, tone: "var(--fg-3)" },
  writing: { fill: 0.5, tone: "var(--brand)" },
  review: { fill: 0.75, tone: "var(--warn)" },
  supervisor: { fill: 0.9, tone: "var(--info)" },
  done: { fill: 1, tone: "var(--ok)", check: true },
};
export function statusGlyph(status: ChapterStatus): SVGSVGElement {
  const g = STATUS_GLYPH[status];
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 14 14");
  svg.setAttribute("class", "status-glyph");
  svg.setAttribute("aria-hidden", "true");
  svg.style.color = g.tone;
  const ring = document.createElementNS(NS, "circle");
  for (const [k, v] of Object.entries({ cx: "7", cy: "7", r: "6", fill: "none", stroke: "currentColor", "stroke-width": "1.5" })) ring.setAttribute(k, v);
  if (g.dashed) ring.setAttribute("stroke-dasharray", "2.36 2.36");
  svg.append(ring);
  if (g.check) {
    const c = document.createElementNS(NS, "circle");
    for (const [k, v] of Object.entries({ cx: "7", cy: "7", r: "6", fill: "currentColor" })) c.setAttribute(k, v);
    const p = document.createElementNS(NS, "path");
    for (const [k, v] of Object.entries({ d: "M4.4 7.2 6.2 9l3.4-3.8", fill: "none", stroke: "var(--surface)", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" })) p.setAttribute(k, v);
    svg.append(c, p);
  } else if (g.fill > 0) {
    const r = 3.25;
    const a = g.fill * 2 * Math.PI;
    const x = 7 + r * Math.sin(a);
    const y = 7 - r * Math.cos(a);
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", `M7 7V${7 - r}A${r} ${r} 0 ${g.fill > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z`);
    p.setAttribute("fill", "currentColor");
    svg.append(p);
  } else if (status === "draft") {
    const d = document.createElementNS(NS, "circle");
    for (const [k, v] of Object.entries({ cx: "7", cy: "7", r: "1.4", fill: "currentColor" })) d.setAttribute(k, v);
    svg.append(d);
  }
  return svg;
}

/** Stato come glifo + etichetta in testo semplice. */
export function statusTag(status: ChapterStatus, label: string): HTMLElement {
  return h("span", { class: "status-tag" }, statusGlyph(status), h("span", { text: label }));
}

/** Scadenza come testo con un piccolo segno: rosso se passata, ambra se oggi. Niente capsule. */
export function dueTag(text: string, tone: "crit" | "warn" | "soon" | "idle"): HTMLElement {
  return h("span", { class: `due-tag due-${tone}` }, tone === "crit" ? icon("alert-circle") : icon(tone === "idle" ? "calendar" : "clock"), h("span", { text }));
}
