# Icone

Generate con **Codex CLI** (`codex exec`, 0.167.0) sul computer di sviluppo, dalla specifica in
[`codex-icons/SPEC.md`](codex-icons/SPEC.md). Comando:

```
codex exec --sandbox workspace-write --skip-git-repo-check "Leggi SPEC.md in questa cartella e crea tutte le icone richieste nella sottocartella icons seguendo la specifica alla lettera. Non modificare SPEC.md."
```

L'uscita originale di Codex è in `codex-icons/original/` (65 file). I file usati dall'app sono in
`src/icons/svg/` e `src/icons/app-icon.svg`.

## Revisione (coerenza, leggibilità a 16 px, peso)

Tutte rispettano griglia 24 px, tratto 1,75, estremità arrotondate e `currentColor`; ogni file sta
sotto i 500 byte (circa 16 KB in tutto). Ritocchi fatti a mano dopo la revisione:

- `thesis.svg` era identica a `file-text.svg`: ora è un foglio con segnalibro, coerente con l'icona dell'app.
- `grip.svg`: tolto il gruppo `<g>` (non previsto dalla specifica), punti come cerchi pieni singoli.
- `target.svg`: il centro era un cerchio di raggio 1 tracciato, a 16 px diventava una macchia; ora è un punto pieno.
- `circle-dashed.svg`: tratteggio regolato perché chiuda in modo uniforme sulla circonferenza.

Note lasciate così: `plan` e `kanban` differiscono per l'altezza delle colonne (sezione e vista
hanno ruoli diversi); `comment` e `chat` condividono il fumetto (si distinguono per i tre punti).
- home.svg: disegnata a mano nello stesso stile (griglia 24, tratto 1.75) quando la voce «Oggi» è diventata «Home»; non viene da Codex.
- table.svg, chart.svg, image.svg: disegnate a mano nello stesso stile per «Grafici e tabelle»; non vengono da Codex.
- quote.svg, compare.svg: disegnate a mano nello stesso stile (griglia 24, tratto 1.75) per le fonti (F2).
