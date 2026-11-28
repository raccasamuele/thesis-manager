import { h } from "./dom";
import { button } from "./widgets";

/**
 * Dialogo modale nella pagina (in un artifact `confirm()` non apre niente). Esc chiude, il focus
 * resta dentro il dialogo e torna dove era alla chiusura.
 */
export function openDialog(opts: { title: string; body: Node | Node[]; foot?: Node[]; wide?: boolean; onClose?: () => void }): { close: () => void; root: HTMLElement } {
  const previous = document.activeElement as HTMLElement | null;
  const titleId = `dlg-${Math.random().toString(36).slice(2, 8)}`;
  const dialog = h(
    "div",
    { class: "dialog" + (opts.wide ? " dialog-wide" : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": titleId },
    h("div", { class: "dialog-head" }, h("h2", { class: "dialog-title", id: titleId, text: opts.title })),
    h("div", { class: "dialog-body" }, opts.body),
    opts.foot?.length ? h("div", { class: "dialog-foot" }, opts.foot) : null,
  );
  const scrim = h("div", { class: "scrim" }, dialog);
  const focusables = () => Array.from(dialog.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")).filter((el) => !el.hasAttribute("disabled"));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") {
      const f = focusables();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    scrim.remove();
    document.removeEventListener("keydown", onKey, true);
    previous?.focus?.();
    opts.onClose?.();
  };
  scrim.addEventListener("mousedown", (e) => { if (e.target === scrim) close(); });
  document.addEventListener("keydown", onKey, true);
  document.body.append(scrim);
  requestAnimationFrame(() => (dialog.querySelector<HTMLElement>("[autofocus], input, select, textarea") ?? focusables()[0])?.focus());
  return { close, root: dialog };
}

/** Conferma nella pagina. Risolve true solo se si preme il pulsante di conferma. */
export function confirmDialog(opts: { title: string; text: string; ok: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    let result = false;
    const d = openDialog({
      title: opts.title,
      body: h("p", { class: "dialog-text", text: opts.text }),
      foot: [
        button({ label: "Annulla", kind: "ghost", onClick: () => d.close() }),
        (() => { const b = button({ label: opts.ok, kind: "primary", onClick: () => { result = true; d.close(); } }); if (opts.danger) b.classList.add("btn-danger"); return b; })(),
      ],
      onClose: () => resolve(result),
    });
  });
}
