# Changelog

Formato ispirato a [Keep a Changelog](https://keepachangelog.com/it/1.1.0/).

## [0.2.0] — 2026-11-27 · Grafici e tabelle

### Aggiunto
- Pannello «Grafici e tabelle» nel capitolo: si collegano fogli Google, `.xlsx`, CSV e immagini
  da Drive o dal computer (app desktop), con anteprima della tabella o dell'immagine.
- Stato «da aggiornare nella tesi» quando il file cambia dopo l'ultima volta che è stato messo
  nella tesi; controllo a ogni sincronizzazione, voce nelle ultime modifiche, avviso in Home,
  conteggio nell'elenco dei capitoli, pulsante «Fatto: aggiornato nella tesi».
- Comando «Collega un grafico o una tabella» nella palette. SheetJS 0.18.5 da cdnjs, caricato
  solo quando serve leggere un `.xlsx`. I materiali entrano nel backup.

### Corretto
- L'avviso «carica l'ultima versione del file» in Home spariva subito dopo il disegno.

## [0.1.0] — 2026-11-27 · F1 «Fondamenta»

### Aggiunto
- Build a file unico `dist/thesis-manager.html` (Vite 5 + TypeScript, budget 300 KB) con i manifest
  per la pubblicazione: capability, regole del database, librerie da cdnjs.
- Identità visiva: token in un solo file, tema chiaro e scuro, 64 icone disegnate con Codex,
  palette dei comandi (Ctrl/⌘+K) e scorciatoie (G H, G T, G P, G I, N, S, Ctrl+J).
- Livello dati sopra `db`: area privata `data/users/<id>/`, `schemaVersion` e migrazioni, una
  scrittura alla volta per documento, timer di 10 s, messaggi d'errore in italiano.
- Sorgenti con la stessa interfaccia: Google Doc, `.docx` su Drive, cartella locale, file caricato.
- Sincronizzazione incrementale: data di modifica, impronte dei paragrafi, capitoli rinominati
  riconosciuti, storico delle parole per giorno, attività recenti.
- Procedura guidata del primo avvio (dati della tesi, sorgente, cartella su Drive facoltativa).
- Home: conto alla rovescia, linea del tempo con tappe, avanzamento con checklist pesata,
  attività di oggi, scadenze, ultime modifiche, parole scritte, priorità suggerite da Claude.
- Tesi: capitoli, sezioni, commenti del relatore per sezione, obiettivi, stato, note, andamento;
  testo del capitolo in sola lettura con i commenti accanto al paragrafo; «Apri in Google Docs».
- Piano: attività con priorità, stima, scadenza e capitolo; lista e kanban (anche da tastiera).
- Backup JSON su Drive, download e ripristino; Diagnostica di capability e connettori.
