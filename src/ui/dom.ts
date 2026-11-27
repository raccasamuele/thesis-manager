/** Piccolo helper per creare elementi DOM senza framework. I testi passano sempre da textContent. */
export type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & {
  class?: string;
  text?: string;
  dataset?: Record<string, string>;
  style?: Partial<CSSStyleDeclaration> | string;
};

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") n.className = String(v);
      else if (k === "text") n.textContent = String(v);
      else if (k === "dataset") Object.assign(n.dataset, v as Record<string, string>);
      else if (k === "style") {
        if (typeof v === "string") n.setAttribute("style", v);
        else Object.assign(n.style, v);
      } else if (k.startsWith("on") && typeof v === "function") {
        n.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k in n && typeof v !== "string") {
        (n as unknown as Record<string, unknown>)[k] = v;
      } else n.setAttribute(k, v === true ? "" : String(v));
    }
  }
  append(n, kids);
  return n;
}

export function append(parent: Node, kids: Child[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(parent, k);
    else parent.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export function clear(n: Element): void {
  while (n.firstChild) n.removeChild(n.firstChild);
}

export function $(sel: string, root: ParentNode = document): HTMLElement | null {
  return root.querySelector(sel);
}

/** Classi condizionali: cx("a", cond && "b"). */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
