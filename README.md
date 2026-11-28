# Thesis Manager

Il centro di controllo della tua tesi, con Claude. Un'app personale che organizza capitoli,
fonti, attività, scadenze, incontri con il relatore e preparazione della discussione, costruita
come **Artifact di Claude** installabile come app desktop. Non scrive la tesi e non la modifica
mai: legge, misura, propone.

**[Presentazione e istruzioni →](https://raccasamuele.it/tesi/)** ·
**[Scarica `thesis-manager.html`](https://github.com/raccasamuele/thesis-manager/releases/latest/download/thesis-manager.html)**

Gratuita e open source (MIT). Serve un account Claude: l'app usa il tuo piano e il tuo database.

## Cosa fa

- **Home**: giorni alla consegna, avanzamento con una checklist pesata e trasparente, scadenze,
  attività aperte, ultime modifiche rilevate; priorità del giorno suggerite da Claude con motivazione.
- **Tesi**: capitoli ricavati dalle intestazioni, parole per capitolo e storico giornaliero,
  commenti del relatore associati alla sezione, stati e note.
- **Grafici e tabelle**: fogli Google, Excel, CSV e immagini collegati a un capitolo, con
  anteprima. A ogni sincronizzazione l'app controlla la data di modifica e segnala quando la
  versione nella tesi va aggiornata. Legge i file, non li modifica mai.
- **Fonti**: biblioteca con filtri e collegamento ai capitoli. Si aggiunge un PDF da Drive o
  dal computer, un DOI o una ricerca nei registri OpenAlex e Crossref (dall'app desktop, con il
  browser integrato). Dei PDF l'app salva il testo pagina per pagina (pdf.js); Claude scrive una
  scheda con 3–6 citazioni letterali, e il codice verifica ogni citazione contro il testo della
  pagina. Domande alla biblioteca con risposta citata per autore e pagina, confronto tra fonti
  (CSV o tabella), esportazione BibTeX e RIS, trascrizione con Claude delle pagine scansionate.
- **Sto iniziando la tesi**: argomento, obiettivo e documentazione → indice e ricerche proposti da
  Claude (modificabili), fonti solo dai registri, piano a ritroso calcolato dall'app dalla consegna,
  documento della tesi nuovo su Drive con l'indice come intestazioni.
- **Revisione**: Claude rilegge capitoli o tesi intera per tipo (linguistica, struttura,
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

## Come averla

Ogni persona pubblica **la propria copia**: «Condividi» su un artifact altrui non basta, perché
database, connettori e file locali sono di chi pubblica.

**Requisiti**: un account claude.ai e l'app desktop di Claude (per l'installazione come app, la
cartella locale e il browser integrato; nel browser e sul telefono l'app funziona con meno
funzioni). Google Drive è facoltativo.

1. Scarica [`thesis-manager.html`](https://github.com/raccasamuele/thesis-manager/releases/latest/download/thesis-manager.html)
   dall'ultima release.
2. Facoltativo: collega Google Drive in claude.ai → Impostazioni → Connettori. Senza Drive si
   usano la cartella sul computer o il caricamento di un `.docx`, `.md` o `.txt`.
3. Nell'app desktop di Claude apri una nuova chat, allega il file e scrivi:
   > Pubblica il file allegato thesis-manager.html come nuovo artifact, usando esattamente le
   > capability indicate nel suo manifest.
4. Apri il link, installa l'artifact come app e segui la procedura guidata.

Il file contiene un blocco leggibile `<script type="application/json" id="thesis-manager-manifest">`
con le capability e le regole del database, così Claude sa cosa dichiarare. È tenuto sotto i 460 KB
perché Claude lo legge per intero prima di pubblicarlo.

### Permessi

L'app chiede ogni permesso solo quando usi la funzione che ne ha bisogno. Puoi rifiutarli: la
sezione che ne dipende lo dice e il resto continua a funzionare (Impostazioni → Diagnostica).

| Capability | A cosa serve |
|---|---|
| `db`, `user` | Salvare i dati della tesi nel database del tuo artifact, nella tua area privata |
| `mcp` Google Drive | Leggere il documento della tesi e le fonti; creare la cartella del progetto e i backup |
| `mcp` browser integrato | Cercare le fonti su OpenAlex e Crossref (solo app desktop) |
| `sample` | Le funzioni con Claude: schede delle fonti, revisione, assistente, briefing, domande |
| `desktop` | Installazione come app e lettura di una cartella sul computer |
| `downloads` | Scaricare backup, BibTeX, RIS, CSV e Markdown |
| `dictation`, `tts` | Rispondere a voce alle domande di prova e sentirle lette (facoltative) |

### Aggiornare

Scarica il nuovo file, allegalo a Claude e chiedi di **aggiornare il tuo Thesis Manager allo
stesso indirizzo**, con le capability del nuovo manifest. I dati restano nel database. Prima di
aggiornare conviene scaricare un backup da Impostazioni.

## Sviluppo

```bash
npm install
npm run dev        # anteprima locale con dati di esempio (senza capability di Claude)
npm test           # Vitest sui moduli puri
npm run build      # produce dist/thesis-manager.html (budget: 460 KB)
```

Stack: Vite 5 + TypeScript senza framework, `vite-plugin-singlefile`, Vitest. Le librerie
(JSZip 3.10.1, pdf.js 3.11.174) si caricano da cdnjs quando servono e non sono incluse nel file.

Struttura: `src/core` moduli puri e testati (Markdown, .docx, sezioni, impronte, avanzamento,
storico, backup, riepilogo per Claude), `src/data` modello e accesso al database, `src/sources`
adattatori delle sorgenti e connettore Drive, `src/app` stato, sincronizzazione e backup,
`src/views` le schermate, `src/ui` componenti, `src/styles/tokens.css` l'unica fonte dei colori.

Per una nuova release: aggiorna la versione in `package.json`, `index.html` (manifest) e
`src/app/backup.ts`, scrivi la voce nel [CHANGELOG](CHANGELOG.md) e crea il tag `vX.Y.Z`. Il
workflow `release.yml` esegue test e build e allega `thesis-manager.html` alla release.

## Privacy

- I dati stanno nel database del tuo artifact, sotto `data/users/<id>/`: non li vede nessun altro,
  neanche chi ha scritto l'app. Non c'è un server di Thesis Manager.
- Nel codice non ci sono identificativi di file, nomi o percorsi.
- Su Drive l'app crea solo file nuovi (la cartella del progetto quando la chiedi, i backup dopo una
  sincronizzazione), mai modifiche a file esistenti. La tesi non viene mai scritta.
- Quando usi una funzione con Claude, il testo necessario (un capitolo, una fonte, un riepilogo)
  passa dal tuo piano Claude. Ogni richiesta è annotata nel registro dell'uso dell'IA, in
  Impostazioni, esportabile in Markdown.
- Lo stato condiviso con il relatore è una copia in sola lettura che pubblichi tu, sotto `shared/`,
  e che puoi ritirare in ogni momento.

## English

Thesis Manager is a personal control center for a degree thesis, built as a Claude Artifact that
installs as a desktop app. It reads your thesis (Google Docs, a local folder or an uploaded .docx)
and tracks chapters, word counts, supervisor comments, sources with verified quotes, tasks,
deadlines, supervisor meetings and defense practice. It never edits your text.

To get your own copy, download `thesis-manager.html` from the latest release, attach it in the
Claude desktop app and ask: *"Publish the attached thesis-manager.html as a new artifact, using
exactly the capabilities listed in its manifest."* Data stays in your artifact's database. The
interface is in Italian.

## Licenza

[MIT](LICENSE)
