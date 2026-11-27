# Thesis Manager — Piano di progetto

Aggiornato il 27 novembre 2026. Questo documento raccoglie le decisioni prese finora, gli esiti
della verifica tecnica (spike) e il piano di sviluppo. È la fonte di riferimento per chi riprende
il lavoro, persona o Claude.

## 1. Cos'è

Thesis Manager è un'app personale che accompagna una tesi di laurea dalla scelta dell'argomento
alla discussione. Non scrive la tesi e non sostituisce Google Docs o Word: è il centro di controllo
da cui si organizzano capitoli, fonti, revisioni, attività e incontri con il relatore, con Claude
come assistente di ricerca e revisore.

Primo utente: una tesi triennale in Ingegneria energetica. Il progetto deve però funzionare per
qualsiasi tesi.

Forma tecnica: un **Artifact di Claude** installabile come app desktop, che usa le capability del
runtime (`db`, `mcp`, `sample`, `desktop`, `downloads`, `user`). Nessun backend proprio.

Distribuzione: repository pubblico su GitHub con licenza **MIT**; landing page sul modello di
Casa, CER e Barman PRO; scheda nel portale raccasamuele.it. Ogni utente pubblica **la propria
copia** dell'app dal file HTML (vedi §8).

## 2. Principi che non si toccano

1. **L'app non modifica mai il testo della tesi.** Legge, analizza, propone. Le correzioni le
   applica l'utente. Le uniche scritture su Drive sono file nuovi (report, briefing, backup) dentro
   la cartella del progetto, sempre su azione esplicita.
2. **Niente informazioni scientifiche inventate.** Metadati bibliografici solo dal testo della fonte
   o da registri (Crossref, OpenAlex). Ogni citazione riportata da Claude viene **verificata dal
   codice** contro il testo del PDF, con la pagina. Ciò che non si verifica è marcato come tale.
3. **Distinguere sempre** tra dato estratto da un documento, interpretazione di Claude e
   suggerimento. Nell'interfaccia sono tre stili diversi.
4. **Dati privati per utente.** Tutto sta sotto `data/users/<id>/` nel database dell'artifact.
   Nel codice non ci sono ID di file, nomi o percorsi di nessuno: si configura tutto dalla procedura
   guidata.
5. **Tracciabilità dell'uso dell'IA.** Ogni testo proposto da Claude (bozze, riscritture, revisioni)
   finisce nel registro d'uso dell'IA, utile per rispettare le regole dell'ateneo e del relatore.
6. **Deterministico prima dell'IA.** Conteggi, scadenze, avanzamento, differenze tra versioni,
   filtri: tutto codice. Claude solo dove serve giudizio o linguaggio.
7. **Funzionare con meno.** Ogni capability può mancare (telefono, browser, consenso negato):
   la sezione che ne dipende lo dice e il resto continua a funzionare.

## 3. Il nome

Verifica del 27/11/2026:

- Non risulta un marchio registrato per la dicitura esatta «Thesis Manager». Le registrazioni USPTO
  trovate riguardano la sola parola «THESIS». Non sono stati consultati EUIPO e UIBM: farlo prima
  del lancio pubblico se si vuole una garanzia formale.
- Esistono progetti con nomi simili o uguali, nessuno con un marchio: un'app Streamlit su GitHub
  («Thesis Manager/Tracker»), la piattaforma «Thesis Management» della TU München, il «Thesis
  Management System» della Erasmus University Rotterdam, il template «CIKGUBYFISA» (che si descrive
  come Malaysian University Thesis Manager), le app «Thesis Planner» e «ThesisTrack.io».
- Conclusione: **il nome si può usare.** È descrittivo, quindi poco distintivo e difficile da
  trovare con una ricerca. Per la landing conviene accompagnarlo con una frase che lo
  caratterizzi (per esempio «il centro di controllo della tua tesi, con Claude») e usare
  un indirizzo coerente con il portale (vedi §9).

## 4. Esiti della verifica tecnica (spike)

Artifact di prova: https://claude.ai/artifact/3W57WGx1cuFNPgYcpvPLrr (privato).
Sorgente: `spike/spike.html` in questa cartella. Contiene codice funzionante per ogni capability ed
è il riferimento per le chiamate: forme dei risultati, gestione degli errori, pdf.js, lettore .docx.

| # | Prova | Esito | Cosa abbiamo imparato |
|---|---|---|---|
| T01 | Persistenza | ✅ | Il `db` conserva i dati tra le sessioni; l'area privata `data/users/<id>` funziona. |
| T02 | Lettura Google Doc | ✅ | Export `text/markdown` con intestazioni `#`, `##`, `###` affidabili (i titoli sono in grassetto `**…**`, da ripulire). `read_file_content` con `includeComments: true` porta i commenti. 1,2 s. |
| T03 | Rilevamento modifiche | ✅ | `modifiedTime` evita letture inutili; l'impronta per paragrafo isola esattamente i paragrafi nuovi. |
| T04 | PDF | ✅ | **Il connettore perde i numeri di pagina** (0/3). pdf.js 3.11.174 da cdnjs, con il worker caricato come script (fake worker), dà il testo pagina per pagina: 2 s per 6–9 pagine, 12 s per 28 pagine dense. |
| T05 | Scheda fonte | ✅ | Livello `default`, 31k caratteri di input, 16 s. 6/6 citazioni letterali alla pagina giusta. Campi assenti lasciati a `null`; pagine manoscritte segnalate come illeggibili. |
| T06 | Assistente con strumenti | ✅ | `sample` con `tools` funziona (2 chiamate, 8 s). La selettività va riprovata con più schede. |
| T07 | Ricerca fonti | ✅ | `host:claude_browser` (`navigate` + `get_page_text`) legge JSON da api.openalex.org e api.crossref.org. 8 s. Solo app desktop e solo per il proprietario dell'artifact. OpenAlex senza chiave: budget giornaliero condiviso per indirizzo IP (circa 100 richieste). |
| T08 | Scrittura su Drive | ✅ | `create_file` crea cartelle (`contentMimeType` cartella), Doc da Markdown o HTML convertiti con stili veri, file JSON non convertiti. |
| T09 | Utilità | 🟡 | Installazione desktop ✅, appunti ✅. **`downloads.save` rifiuta l'estensione `.bib`** (`rejected_extension`). |
| T10 | Smartphone | ✅ | Sul telefono funzionano `db`, `mcp`, `sample`, `user`, `downloads`. Mancano accesso ai file e browser integrato. |
| T11 | Portabilità | ⏳ | Da fare con l'app vera (§8). |
| T12 | Word (.docx) | 🟡 | JSZip 3.10.1 + DOMParser: intestazioni dal livello di struttura degli stili (funziona con «Titolo 1»), equazioni OMML lette come testo. Commenti non verificati: **l'export .docx di Google Docs non contiene i commenti**. Serve un .docx con un commento aggiunto in Word. |
| T13 | Cartella locale | ✅ | `desktop.fs` con permesso `full-access` legge cartella e .docx dal disco (20 ms). Concesso perché l'artifact è dell'utente stesso. |

Forme dei risultati osservate (non stampare mai valori reali nel codice):
- `search_files` → `payload.files[]` con `id`, `title`, `mimeType`, `modifiedTime`, `parentId`, `viewUrl`.
- `read_file_content` → `payload` con `fileContent`, `title`, `viewUrl`.
- `download_file_content` → il file arriva come blocco risorsa in `result.content`;
  `payload.content` vale «(file sent separately)». Cercare la stringa base64 nei blocchi.
- `create_file` → `payload` con `id`, `title`, `mimeType`, `viewUrl`.
- `host:claude_browser` `get_page_text` → testo con un'intestazione (Title, URL, ---) e poi il
  corpo: il JSON va dal primo `{` all'ultimo `}`.

Ancora da verificare (in F1 o quando serve):
- commenti in un .docx scritto con Word;
- pagine scansionate inviate a Claude come immagini (`sample` con `images: true`);
- quali estensioni accetta `downloads.save` (`.json`, `.txt`, `.ris`, `.csv`);
- limiti pratici di `sample` su analisi in serie (coda di 20–30 PDF);
- connettori Gmail e Google Calendar (non collegati oggi) e cosa espongono;
- pubblicazione dell'app dalla chat di claude.ai, non solo da Claude Code (T11).

## 5. Architettura

```
Thesis Manager (Artifact installato come app desktop; usabile anche nel browser e sul telefono)
├─ UI: TypeScript senza framework, un solo file HTML; librerie da cdnjs (pdf.js, JSZip, grafici)
├─ db (data/users/<id>/…): progetto, capitoli, fonti, pagine, segnalazioni, attività,
│                          incontri, decisioni, registro IA, impronte, storico parole
├─ Sorgenti (adattatori con la stessa interfaccia):
│    A. Google Drive (mcp «Google Drive»)  B. cartella locale (desktop.fs)  C. caricamento manuale
├─ Claude (sample): estrazioni (quick/default), revisioni (default/complex), assistente con tools
├─ Ricerca (host:claude_browser → OpenAlex, Crossref): solo app desktop
└─ Uscite: Doc su Drive (report, briefing), backup JSON su Drive, appunti, downloads
```

Capability da dichiarare alla pubblicazione (le stesse dello spike):

```json
{
  "db": {},
  "user": {},
  "mcp": { "servers": [
    { "server": "Google Drive", "tools": ["search_files", "read_file_content", "download_file_content", "get_file_metadata", "create_file"] },
    { "server": "host:claude_browser", "tools": ["navigate", "get_page_text"] }
  ] },
  "sample": {},
  "downloads": true,
  "desktop": {}
}
```

Più il tag `<script type="application/json" id="claude-artifacts-manifest">{"permissions":["full-access"]}</script>`
per l'accesso ai file locali. Aggiungere `sample: {images: true}` solo quando si implementano le
pagine scansionate.

Regole del database (bozza):

```json
{ "rules": [ { "path": "data/users/{self}", "write": "interact" } ] }
```

La vista in sola lettura per il relatore (F4) userà un percorso condiviso esplicito, per esempio
`shared/status`, scritto solo dal proprietario: nient'altro esce dall'area privata.

### Modello dei dati (prima versione)

Radice per utente: `data/users/<id>/` (collezione). Documenti e sottocollezioni:

| Percorso (sotto la radice) | Contenuto |
|---|---|
| `project` | Titolo, corso, relatore, date, obiettivi, metodologia, linee guida, sorgente scelta (A/B/C con riferimenti), versione dello schema |
| `project/chapters/<id>` | Titolo, livello, ordine, obiettivi, stato, parole, note, data ultima revisione, collegamento alla sezione |
| `project/sources/<id>` | Metadati verificati, scheda strutturata, verifica delle citazioni, capitoli associati, stato di lettura, riferimento al file |
| `project/sourcePages/<id>-<n>` | Testo pagina per pagina, a blocchi di meno di 200 KB per documento |
| `project/findings/<id>` | Segnalazione di revisione: capitolo, passaggio, tipo, gravità, descrizione, motivazione, proposta, fonti, stato, storico |
| `project/tasks/<id>` | Titolo, collegamenti (capitolo, fonte, incontro), priorità, durata stimata, scadenza, stato, dipendenze |
| `project/meetings/<id>` | Data, argomenti, appunti, decisioni, azioni, briefing |
| `project/decisions/<id>` | Decisione, data, motivazione, origine |
| `project/aiLog/<yyyy-mm>` | Registro d'uso dell'IA aggregato per mese (un documento al mese, per i limiti di quantità) |
| `project/snapshots/<fileKey>` | Impronte dei paragrafi e `modifiedTime` per ogni documento seguito |
| `project/history/<yyyy>` | Parole per capitolo per giorno, aggregate per anno |
| `settings` | Tema, disponibilità settimanale, preferenze |

Limiti da rispettare: documenti al massimo 256 KiB; al massimo 25.000 documenti per artifact;
una scrittura alla volta per documento; mai scritture da `onSnapshot` o dal rendering.
Ogni documento porta `schemaVersion`, per le migrazioni.

### Costi e consumo

- Nessuna chiamata a Claude all'apertura, salvo un prompt stabile già in cache.
- Estrazione delle schede una volta per fonte; si rifà solo se il file cambia.
- Revisione incrementale: solo i paragrafi nuovi o modificati, grazie alle impronte.
- Livello `quick` per classificazioni e piccoli JSON, `default` per schede e revisioni,
  `complex` solo per la revisione scientifica.
- Analisi in serie in coda sequenziale, con stato salvato nel db e ripresa dopo la chiusura.

## 6. Interfaccia

Sezioni della barra laterale (sette invece delle dieci della proposta iniziale):

1. **Oggi**: cosa fare oggi (calcolato), scadenze, avanzamento, prossimo incontro, segnalazioni
   gravi aperte, priorità suggerite da Claude con motivazione.
2. **Tesi**: struttura dei capitoli; per ogni capitolo obiettivi, fonti, attività, segnalazioni,
   note, osservazioni del relatore (dai commenti).
3. **Fonti**: biblioteca, filtri, domande in linguaggio naturale, confronto, ricerca di nuove fonti,
   esportazione BibTeX/RIS.
4. **Revisione**: tutte le segnalazioni, con filtri e stati (da valutare, accettata, rifiutata,
   risolta) e storico.
5. **Piano**: lista e kanban delle attività; timeline per settimane (il Gantt più avanti).
6. **Relatore**: incontri, briefing, decisioni (F4).
7. **Impostazioni**: progetto, sorgente, connessioni, backup, diagnostica.

L'**assistente** non è una sezione: è un pannello laterale apribile ovunque (Ctrl+K) che conosce la
schermata aperta. Interfaccia in italiano, tema chiaro e scuro, utilizzabile anche a 400 px.

### Identità visiva

L'interfaccia deve essere curata, moderna e intuitiva, non banale: la qualità di uno strumento
come Linear o Notion, non quella di un pannello generico o di una chat.

- **Colore**: arancione SaaS come accento del marchio. Valore di partenza `#F2611D`
  (circa `oklch(0.67 0.19 43)`) per marchio, riempimenti, indicatori e focus. Per testo, link e
  pulsanti con testo bianco serve un arancione più profondo, intorno a `#C2410C`, che rispetta il
  contrasto WCAG AA 4,5:1. Nel tema scuro l'accento schiarisce (intorno a `#FF8A4C`). Neutri
  leggermente caldi, in armonia con l'arancione. Il colore semantico (verde, ambra, rosso per gli
  stati) resta separato dall'accento.
- **Carattere**: un'impronta riconoscibile ma da strumento di lavoro: tipografia con scala
  definita, numeri tabellari, densità da software gestionale.
- **Interazione**: palette dei comandi (Ctrl+K), scorciatoie da tastiera, stati vuoti progettati
  che spiegano cosa comparirà, caricamenti a scheletro, transizioni brevi e misurate,
  `prefers-reduced-motion` rispettato.
- **Stato a colpo d'occhio**: pill e chip per gli stati, anelli o barre di avanzamento, gravità
  delle segnalazioni come striscia colorata.
- **Da evitare**: gli stili tipici delle interfacce generate dall'IA (gradienti viola, emoji come
  icone, tutto centrato, ombre e raggi uguali ovunque).
- **Icone**: un set coerente disegnato apposta (griglia 24 px, tratto uniforme, estremità
  arrotondate) per le sezioni e le azioni, più l'icona dell'app (256 px, usata anche nel dock
  dell'app desktop). Si creano con **Codex da riga di comando** (`codex exec`, versione installata
  0.167.0) come SVG ottimizzati, poi Claude li controlla per coerenza e peso. Restano dentro il
  budget di 300 KB del file.

Avanzamento: niente punteggio di qualità generato dall'IA. Per ogni capitolo una checklist pesata
e trasparente (obiettivi coperti, fonti associate, segnalazioni gravi aperte = 0, revisione del
relatore, parole rispetto all'obiettivo).

## 7. Fasi di sviluppo

| Fase | Contenuto | Fine fase |
|---|---|---|
| **F0 Spike** | Fatto (§4). | ✅ |
| **F1 Fondamenta** | Repository e build a file unico; livello dati e migrazioni; procedura guidata; adattatori sorgente A, B, C; capitoli dalle intestazioni con conteggio parole, commenti e storico; attività (lista e kanban); «Oggi» deterministico più priorità di Claude; backup su Drive e ripristino; diagnostica (le prove dello spike come pannello). | Si usa ogni giorno per la tesi vera, senza schede né revisioni. |
| **F2 Fonti** | Estrazione con pdf.js e cache delle pagine; schede con verifica delle citazioni; biblioteca con filtri; domande con tools; tabelle di confronto; ricerca OpenAlex e verifica Crossref; BibTeX/RIS (appunti e file su Drive); pagine scansionate come immagini. | La biblioteca sostituisce gli appunti sulle fonti. |
| **F3 Revisione e assistente** | Revisione per capitolo o tesi intera e per tipo (linguistica, strutturale, tecnica, coerenza, citazioni, linee guida); segnalazioni con stati e storico; revisione incrementale; mappa affermazioni ↔ fonti; pannello assistente; scrittura assistita (scaletta, migliora il mio testo, bozza con segnaposto `[DATO MANCANTE]` e `[FONTE?]`); registro d'uso dell'IA. | Il primo capitolo vero passa da una revisione completa. |
| **F4 Relatore** | Incontri, briefing prima dell'incontro, appunti disordinati → azioni; vista in sola lettura condivisibile col relatore; Gmail e Calendar se i connettori lo permettono. | Primo incontro preparato con l'app. |
| **F5 Dati e discussione** | Glossario di simboli e unità; controlli dimensionali; materiali tecnici per capitolo; preparazione della discussione con dettatura e voce. | — |
| **F6 Rilascio** | Prova di portabilità T11; file di rilascio; README; landing; scheda nel portale; repository pubblico. | Una persona esterna installa la sua copia seguendo solo la landing. |

Ogni fase si chiude con la pubblicazione dell'artifact aggiornato e una nota nel CHANGELOG.

## 8. Distribuzione: come un'altra persona ottiene la sua copia

«Condividi» sull'artifact non basta: condivide l'istanza del proprietario, e per chi è fuori dal
suo account il database è in sola lettura e i connettori, il browser integrato e i file locali non
sono disponibili. Ogni persona deve pubblicare la propria copia.

1. Scarica `thesis-manager.html` dalla release su GitHub (o dalla landing).
2. Collega Google Drive in claude.ai → Impostazioni → Connettori (facoltativo: senza Drive si
   usano la cartella locale o il caricamento manuale).
3. Apre l'app desktop di Claude, allega il file e incolla:
   > Pubblica il file allegato thesis-manager.html come nuovo artifact, usando esattamente le
   > capability indicate nel suo manifest.
4. Apre il link, accetta i consensi, installa come app, segue la procedura guidata.

Per questo il file HTML contiene un blocco leggibile
`<script type="application/json" id="thesis-manager-manifest">` con le capability e le regole del
db (§5). Aggiornare: allegare il nuovo file e chiedere a Claude di aggiornare il proprio Thesis
Manager allo stesso indirizzo; il database resta.

Il file deve restare piccolo (obiettivo: meno di 300 KB) perché Claude lo legge per intero prima di
pubblicarlo. Le librerie si caricano da cdnjs, non si includono.

«Condividi» resta utile per due cose: la vista in sola lettura per il relatore e la demo sulla
landing.

## 9. Repository, licenza, landing

- **Repository**: `thesis-manager` su GitHub, privato durante lo sviluppo, pubblico al rilascio
  (F6). Licenza MIT. README in italiano con una sezione in inglese.
- **Struttura**: Vite 5 + TypeScript come raccasamuele.it; `vite-plugin-singlefile` per produrre
  `dist/thesis-manager.html`; Vitest per i moduli puri (lettore .docx, sezioni dal Markdown,
  impronte e differenze, verifica delle citazioni, BibTeX/RIS, avanzamento, piano).
- **Landing**: sul modello di Casa, CER e Barman PRO (guardarne struttura e stile all'inizio di F6).
  Sezione «Come averla» con requisiti, quattro passi, prompt da copiare, permessi, privacy,
  aggiornamenti e domande frequenti (§8).
- **Indirizzo**: proposta `thesismanager.raccasamuele.it`, coerente con `barmanpro.raccasamuele.it`.
  Alternativa più corta: `tesi.raccasamuele.it`. Da decidere.
- **Portale**: nuova famiglia in `src/progetti.ts` di raccasamuele.it (per esempio «Per lo studio»),
  scheda con `stato: 'in-arrivo'` fino al rilascio.

## 10. Rischi

| Rischio | Mitigazione |
|---|---|
| Consumo del piano Claude o `rate_limited` in analisi in serie | Coda sequenziale, livello quick dove basta, analisi incrementali, nessuna chiamata all'apertura |
| Formato dei risultati del connettore che cambia | Lettura tollerante (come nello spike), test sui documenti reali, pannello diagnostica |
| Perdita del db se l'artifact viene eliminato | Backup automatico su Drive a ogni sincronizzazione, ripristino da file |
| Runtime ancora giovane (contract 0.2.x) | Contract fissato a una versione; dati esportabili |
| Citazioni o metadati inventati | Verifica da codice, campi «non verificato», metadati da Crossref |
| File HTML troppo pesante da distribuire | Librerie da CDN, nessun framework, budget di 300 KB controllato in build |
| OpenAlex limitato senza chiave | Cache dei risultati nel db; chiave gratuita opzionale inserita dall'utente nelle impostazioni |

## 11. Decisioni aperte

- Indirizzo della landing (§9).
- Nome della famiglia nel portale.
- Se e quando consultare EUIPO e UIBM per il nome.
