# Thesis Manager: specifica del set di icone (per `codex exec`)

Crea nella cartella `icons/` un set di icone SVG coerente per un'app gestionale (stile strumento di lavoro, come Linear o Notion: geometrico, sobrio, leggibile a 16 px). Più `icons/app-icon.svg`.

## Regole per TUTTE le icone del set (tranne app-icon)
- Radice esattamente: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">`
- Nessun attributo width/height, nessun `<title>`, `<desc>`, id, class, style, commento, transform, metadata, `<defs>`, gradiente, testo.
- Solo tratti (stroke): nessun riempimento, salvo punti piccoli realizzati come `<circle r="1" fill="currentColor" stroke="none"/>` quando serve un punto (es. "more", "info").
- Area utile: da 3 a 21 su entrambi gli assi (margine 3 px). Forme principali di dimensione ottica simile tra icone: un quadrato pieno occupa circa 16x16, un cerchio circa 18 di diametro.
- Raggi degli angoli coerenti: rettangoli con `rx="2"` (o 1.5 per elementi piccoli). Coordinate allineate a .0 o .5, al massimo 2 decimali. Preferisci `<path>`, `<rect>`, `<circle>`, `<line>`, `<polyline>`.
- Al massimo 4 elementi per icona quando possibile; nessun dettaglio sotto 2 px che a 16 px diventerebbe una macchia.
- Ogni file sotto 500 byte, su una riga, senza spazi superflui.
- Nessuna emoji, nessuna scintilla "AI", nessuna lettera.

## Nomi e significati (file `icons/<nome>.svg`)
Sezioni: `today` (oggi: calendario con un giorno evidenziato da un piccolo cerchio), `thesis` (tesi: documento con angolo piegato e righe di testo), `sources` (fonti: libri in piedi su uno scaffale), `review` (revisione: documento con segno di spunta o lente), `plan` (piano: tre colonne kanban di altezza diversa), `supervisor` (relatore: persona con un fumetto), `settings` (impostazioni: tre cursori orizzontali con manopole, NON l'ingranaggio).
Azioni: `search`, `plus`, `sync` (due frecce circolari), `edit` (matita), `trash`, `close` (x), `chevron-left`, `chevron-right`, `chevron-down`, `arrow-up-right` (link esterno), `filter` (imbuto), `sort` (frecce su/giù), `command` (simbolo ⌘), `more` (tre punti orizzontali), `list` (elenco puntato), `kanban` (colonne), `calendar`, `clock`, `flag` (priorità), `grip` (sei punti per trascinare), `folder`, `cloud` (Drive generico, senza marchio), `file-text` (file .docx), `upload` (freccia su da una base), `download`, `copy`, `backup` (nuvola con freccia su), `restore` (freccia circolare antioraria con punta), `compass` (suggerimenti di Claude: bussola), `note` (foglietto con angolo), `comment` (fumetto rettangolare), `sun`, `moon`, `menu` (tre linee), `sidebar` (rettangolo con colonna a sinistra), `keyboard`, `target` (obiettivo parole), `link`.
Stati: `check`, `check-circle`, `circle` (da fare), `circle-half` (in corso: cerchio con metà sinistra tratteggiata da linee o semicerchio interno), `circle-dashed` (bozza: cerchio tratteggiato con dash), `alert-triangle`, `alert-circle`, `info`, `x-circle`, `lock`, `plug` (connettore), `plug-off` (connettore staccato: spina con barra diagonale), `database`, `user`, `globe` (browser integrato), `monitor` (app desktop), `chat` (Claude: fumetto con tre puntini), `pulse` (attività/modifiche: linea ECG), `trend-up`.

## Icona dell'app: `icons/app-icon.svg`
- `viewBox="0 0 256 256"`, nessun width/height.
- Fondo: quadrato arrotondato a tutto campo (`rx="56"`) colore arancione del marchio `#F2611D`; un leggero passaggio di tono è ammesso solo verso `#E2551A` in basso (gradiente lineare verticale, unico `<defs>` permesso nel progetto).
- Simbolo bianco `#FFFFFF` centrato, area circa 136x136: un foglio di tesi stilizzato (rettangolo verticale con angolo piegato) attraversato in basso a destra da un segnalibro/nastro, oppure con un anello di avanzamento parziale (arco di circa 270°) che lo circonda. Tratti spessi (circa 14 px) con estremità arrotondate, pochi elementi, riconoscibile a 32 px nel dock.
- Nessun testo, nessuna lettera, nessuna ombra esterna, nessuna emoji.
- Sotto 2 KB.

## Consegna
- Un file per icona in `icons/`, più `icons/index.json` con `{ "nome": "significato" }`.
- Ottimizza a mano (niente strumenti esterni necessari): una riga per file.
- Alla fine stampa l'elenco dei file con la loro dimensione in byte.
