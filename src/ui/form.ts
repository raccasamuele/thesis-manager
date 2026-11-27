import { h } from "./dom";

let seq = 0;
/** Campo con etichetta collegata. */
export function field(label: string, control: HTMLElement, opts: { hint?: string; span2?: boolean } = {}): HTMLElement {
  const id = control.id || `f-${++seq}`;
  control.id = id;
  return h("div", { class: "field" + (opts.span2 ? " span-2" : "") }, h("label", { for: id, text: label }), control, opts.hint ? h("span", { class: "hint", text: opts.hint }) : null);
}

export function input(value: string | number | null | undefined, opts: { type?: string; placeholder?: string; min?: string; step?: string; onChange?: (v: string) => void; onInput?: (v: string) => void } = {}): HTMLInputElement {
  const el = h("input", { class: "input", type: opts.type ?? "text", placeholder: opts.placeholder, min: opts.min, step: opts.step });
  el.value = value == null ? "" : String(value);
  if (opts.onChange) el.addEventListener("change", () => opts.onChange!(el.value));
  if (opts.onInput) el.addEventListener("input", () => opts.onInput!(el.value));
  return el;
}

export function select<T extends string>(value: T, options: Array<[T, string]>, onChange?: (v: T) => void): HTMLSelectElement {
  const el = h("select", { class: "select" }, options.map(([v, l]) => h("option", { value: v, text: l })));
  el.value = value;
  if (onChange) el.addEventListener("change", () => onChange(el.value as T));
  return el;
}

export function textarea(value: string, opts: { placeholder?: string; rows?: number; onChange?: (v: string) => void } = {}): HTMLTextAreaElement {
  const el = h("textarea", { class: "textarea", placeholder: opts.placeholder, rows: String(opts.rows ?? 3) });
  el.value = value;
  if (opts.onChange) el.addEventListener("change", () => opts.onChange!(el.value));
  return el;
}

export const numOrNull = (v: string): number | null => {
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return v.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};
export const dayOrNull = (v: string): string | null => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
