import { h } from "./dom";
import { icon } from "../icons";

let host: HTMLElement | null = null;
export type ToastKind = "ok" | "warn" | "crit" | "info";
const ICON: Record<ToastKind, string> = { ok: "check-circle", warn: "alert-triangle", crit: "alert-circle", info: "info" };

/** Messaggio breve in basso a destra; annunciato agli screen reader. */
export function toast(text: string, kind: ToastKind = "info", ms = 4200): void {
  if (!host) {
    host = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
    document.body.append(host);
  }
  const t = h("div", { class: "toast", dataset: { kind } }, icon(ICON[kind]), h("span", { text }));
  host.append(t);
  setTimeout(() => t.remove(), ms);
}
