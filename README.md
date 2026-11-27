# Thesis Manager

Il centro di controllo della tua tesi, con Claude. Un'app personale che organizza capitoli,
attività, scadenze e osservazioni del relatore, costruita come **Artifact di Claude** installabile
come app desktop. Non scrive la tesi e non la modifica mai: legge, misura, propone.

> Stato: in sviluppo, fase F1 «Fondamenta» (vedi [PLAN.md](PLAN.md)).

## Cosa fa

- **Home**: giorni alla consegna, avanzamento con una checklist pesata e trasparente, scadenze,
  attività aperte, ultime modifiche rilevate; priorità del giorno suggerite da Claude con motivazione.
- **Tesi**: capitoli ricavati dalle intestazioni, parole per capitolo e storico giornaliero,
  commenti del relatore associati alla sezione, stati e note.
- **Grafici e tabelle**: fogli Google, Excel, CSV e immagini collegati a un capitolo, con
  anteprima. A ogni sincronizzazione l'app controlla la data di modifica e segnala quando la
  versione nella tesi va aggiornata. Legge i file, non li modifica mai.
- **Fonti** (F2): biblioteca con filtri e collegamento ai capitoli. Si aggiunge un PDF da Drive o
  dal computer, un DOI o una ricerca nei registri OpenAlex e Crossref (dall'app desktop, con il
  browser integrato). Dei PDF l'app salva il testo pagina per pagina (pdf.js); Claude scrive una
  scheda con 3–6 citazioni letterali, e il codice verifica ogni citazione contro il testo della
  pagina. Domande alla biblioteca con risposta citata per autore e pagina, confronto tra fonti
  (CSV o tabella), esportazione BibTeX e RIS, trascrizione con Claude delle pagine scansionate.
- **Sto iniziando la tesi**: argomento, obiettivo e documentazione → indice e ricerche proposti da
  Claude (modificabili), fonti solo dai registri, piano a ritroso calcolato dall'app dalla consegna,
  documento della tesi nuovo su Drive con l'indice come intestazioni.
- **Revisione** (F3): Claude rilegge capitoli o tesi intera per tipo (linguistica, struttura,
  tecnica, coerenza, citazioni, linee guida) e segnala solo i passaggi con un problema, verificati
  alla lettera nel testo; stati e storico; dalla seconda volta rilegge solo i paragrafi cambiati.
- **Assistente** (Ctrl/⌘+I): domande con accesso a capitoli, segnalazioni, attività e fonti;
  scaletta, «migliora il mio testo» con le differenze, bozza con `[DATO MANCANTE]` e `[FONTE?]`.
  Nel capitolo, la mappa delle affermazioni che richiedono una fonte. Si copia: la tesi non si tocca.
- **Relatore** (G L): incontri, briefing prima dell'incontro (fatti dell'app + punti di Claude),
  appunti trasformati in decisioni e attività del Piano, stato in sola lettura da condividere.
- **Dati tecnici** (G D): glossario di simboli e sigle, controlli dimensionali delle formule, unità
  scritte male o in modi diversi nel testo.
- **Discussione** (G C): presentazione a tempo, domande probabili della commissione, prove di
  risposta a voce con statistiche e commento.
- **Uso dell'IA**: registro di ogni testo prodotto da Claude, in Impostazioni, esportabile in Markdown.
- **Piano**: attività con priorità, durata, scadenza e capitolo; vista lista e kanban.
- **Sorgenti**: Google Doc (Drive), file `.docx` su Drive, cartella sul computer (app desktop),
  caricamento manuale di un `.docx`, `.md` o `.txt`. La sincronizzazione rilegge il documento solo
  se è cambiato e confronta le impronte dei paragrafi per dire cosa è cambiato.
- **Backup** JSON su Drive dopo ogni sincronizzazione con modifiche (un file nuovo ogni volta),
  download sul computer e ripristino da file con conferma.
- **Diagnostica**: stato di ogni capability e connettore.

## Sviluppo

```bash
npm install
npm run dev        # anteprima locale con dati di esempio (senza capability di Claude)
npm test           # Vitest sui moduli puri
npm run build      # produce dist/thesis-manager.html (budget: 380 KB)
```

Stack: Vite 5 + TypeScript senza framework, `vite-plugin-singlefile`, Vitest. Le librerie
(JSZip 3.10.1, pdf.js 3.11.174) si caricano da cdnjs quando servono e non sono incluse nel file.

## Come averla

Ogni persona pubblica la propria copia (il database e i connettori sono di chi pubblica):

1. Scarica `thesis-manager.html` (da `dist/` dopo la build, o dalle release).
2. Facoltativo: collega Google Drive in claude.ai → Impostazioni → Connettori.
3. Nell'app desktop di Claude allega il file e scrivi:
   > Pubblica il file allegato thesis-manager.html come nuovo artifact, usando esattamente le
   > capability indicate nel suo manifest.
4. Apri il link, accetta i consensi, installa come app e segui la procedura guidata.

Il file contiene un blocco `<script type="application/json" id="thesis-manager-manifest">` con le
capability e le regole del database. Per aggiornare, allega il nuovo file e chiedi a Claude di
aggiornare il tuo Thesis Manager allo stesso indirizzo: i dati restano.

Struttura: `src/core` moduli puri e testati (Markdown, .docx, sezioni, impronte, avanzamento,
storico, backup, riepilogo per Claude), `src/data` modello e accesso al database, `src/sources`
adattatori delle sorgenti e connettore Drive, `src/app` stato, sincronizzazione e backup,
`src/views` le schermate, `src/ui` componenti, `src/styles/tokens.css` l'unica fonte dei colori.

## Privacy

Tutti i dati stanno nel database del tuo artifact, sotto `data/users/<id>/`. Nel codice non ci sono
identificativi di file, nomi o percorsi. Su Drive l'app crea solo file nuovi (la cartella del
progetto quando premi «Crea la cartella», i backup dopo una sincronizzazione), mai modifiche a file
esistenti. «Suggerisci le priorità» invia a Claude un riepilogo di capitoli, attività e scadenze,
non il testo della tesi.

## English

Thesis Manager is a personal control center for a degree thesis, built as a Claude Artifact that
installs as a desktop app. It reads your thesis (Google Docs, a local folder or an uploaded .docx),
tracks chapters, word counts, supervisor comments, tasks and deadlines, and never edits your text.
Publish your own copy from `thesis-manager.html` with the prompt above. Interface in Italian.

## Licenza

[MIT](LICENSE)
