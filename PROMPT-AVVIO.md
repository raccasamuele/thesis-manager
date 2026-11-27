# Prompt di avvio — Thesis Manager, fase F1

Da incollare come primo messaggio nel Progetto Claude (oppure in una sessione Claude Code aperta su
questa cartella). Il testo tra le due linee è il prompt.

---

Avviamo lo sviluppo di **Thesis Manager**, un'app personale per gestire una tesi di laurea, costruita
come Artifact di Claude installabile come app desktop. Prima di tutto leggi per intero `PLAN.md`:
contiene i principi, gli esiti della verifica tecnica, l'architettura, il modello dei dati e le
fasi. `spike/spike.html` è il prototipo di verifica: usalo come riferimento per le chiamate alle
capability (`db`, `mcp` con Google Drive e `host:claude_browser`, `sample`, `desktop`, `downloads`,
`user`), per le forme dei risultati e per la gestione degli errori. Prima di scrivere codice che usa
le capability, carica la skill `artifact-capabilities` e leggi le definizioni dei tipi.

Obiettivo di questa sessione: **la fase F1 «Fondamenta»** del piano, cioè un'app che posso usare ogni
giorno per la mia tesi, ancora senza schede delle fonti né revisioni.

**L'interfaccia conta quanto le funzioni.** La voglio curata, moderna, intuitiva e non banale: la
qualità di Linear o Notion, non un pannello generico e non una chat. Segui la sezione «Identità
visiva» del piano:
- accento **arancione SaaS**, partendo da `#F2611D`, con una variante più profonda (circa `#C2410C`)
  per testo e pulsanti con testo bianco, così da rispettare il contrasto WCAG AA, e una più chiara
  per il tema scuro;
- neutri leggermente caldi;
- tipografia con scala definita e numeri tabellari;
- palette dei comandi (Ctrl+K) e scorciatoie da tastiera;
- stati vuoti progettati e caricamenti a scheletro;
- pill e indicatori di stato leggibili a colpo d'occhio;
- transizioni brevi.

Evita gli stili tipici delle interfacce generate dall'IA. Prima di disegnare l'interfaccia carica le
skill di design disponibili (per esempio `impeccable` e `artifact-design`) e definisci i token
(colori nei due temi, tipografia, spaziature, raggi) in un unico file.

**Icone con Codex.** Il set di icone (sezioni, azioni, stati) e l'icona dell'app a 256 px, usata
anche nel dock dell'app desktop, falli creare a **Codex da riga di comando** con `codex exec`
(installato, versione 0.167.0). Dagli una specifica precisa: SVG su griglia 24 px, tratto uniforme
di 1,75 px, estremità arrotondate, `currentColor`, nessun testo, file ottimizzati. Poi controlla tu
coerenza, leggibilità a 16 px e peso. L'icona dell'app usa l'arancione del marchio. Le icone
stanno dentro il budget di 300 KB del file.

In ordine:

0. **Identità visiva**: token di design, icone con Codex, una schermata «Oggi» di prova da farmi
   vedere prima di andare avanti con il resto dell'interfaccia.
1. **Repository**: Vite 5 + TypeScript senza framework (come il mio sito raccasamuele.it),
   `vite-plugin-singlefile` per produrre `dist/thesis-manager.html`, Vitest, licenza MIT, README in
   italiano, `.gitignore`, CHANGELOG. Nel file HTML finale: il blocco
   `<script type="application/json" id="thesis-manager-manifest">` con capability e regole del db, e
   il tag `claude-artifacts-manifest` con `full-access`. Librerie (pdf.js 3.11.174, JSZip 3.10.1) da
   cdnjs, mai incluse. Controllo in build: il file deve restare sotto i 300 KB.
2. **Livello dati**: un modulo che incapsula `db` con i percorsi del §5 del piano, tutto sotto
   `data/users/<id>/`, `schemaVersion` su ogni documento, una scrittura alla volta per documento,
   timer di 10 s sul caricamento, gestione dei codici d'errore.
3. **Procedura guidata** al primo avvio: dati della tesi (si possono lasciare vuoti e completare dopo),
   scelta della sorgente (Google Drive, cartella sul computer, caricamento manuale) e, se Drive,
   creazione facoltativa della struttura di cartelle, solo dopo conferma.
4. **Adattatori sorgente** con un'interfaccia comune: Google Doc (export Markdown per le intestazioni,
   `read_file_content` con commenti), `.docx` (lettore dello spike, da portare in un modulo testato),
   cartella locale con `desktop.fs`. Rilevamento delle modifiche con `modifiedTime` e impronte per
   paragrafo.
5. **Tesi**: capitoli dalle intestazioni, conteggio parole per capitolo, commenti del relatore
   associati alla sezione, storico giornaliero delle parole, stati del capitolo modificabili, note.
6. **Piano**: attività con priorità, durata stimata, scadenza, stato, collegamento a un capitolo;
   vista lista e kanban.
7. **Oggi**: giorni alla consegna, avanzamento (checklist pesata, niente punteggi dell'IA), scadenze,
   attività aperte, ultime modifiche rilevate; un pulsante «Suggerisci le priorità» che chiede a Claude
   (livello default) una motivazione su cosa fare oggi, a partire da un riepilogo compatto dei dati.
8. **Backup e ripristino**: backup JSON su Drive nella cartella del progetto dopo ogni
   sincronizzazione; ripristino da file.
9. **Diagnostica** in Impostazioni: stato di ogni capability e connettore, come l'intestazione dello
   spike.

Vincoli:
- L'app **non scrive mai** nella tesi. Su Drive crea solo file nuovi, su azione esplicita.
- Nessun dato personale, ID di file o percorso nel codice.
- Interfaccia in italiano, tema chiaro e scuro, utilizzabile a 400 px di larghezza, accessibile da
  tastiera. Strumento di lavoro curato, non una chat.
- Ogni capability può mancare: la sezione che ne dipende lo dice, il resto funziona.
- Test Vitest per i moduli puri: sezioni dal Markdown, lettore .docx, impronte e differenze,
  avanzamento.
- Pubblica l'artifact solo quando la fase è usabile, dichiarando le capability del §5. Se da qui non
  puoi pubblicare artifact, prepara `dist/thesis-manager.html` e dimmi come lo pubblico io dall'app
  desktop. Ricorda che browser integrato e file locali si provano solo nell'app desktop.

Prima di scrivere codice, proponimi in breve la struttura delle cartelle e dei moduli e l'ordine dei
commit, e aspetta il mio via.

---

## Come avviarlo

**In un Progetto Claude (claude.ai/code)**: serve un repository GitHub.
1. Crea un repository **privato** `thesis-manager` su GitHub, vuoto (senza README né licenza).
2. Il repository locale è già inizializzato sul ramo `main` con il primo commit: collega l'origine
   GitHub e fai push.
3. Apri una sessione di Claude Code su questa cartella e scrivi `/send-to-project`, poi incolla il
   prompt qui sopra. Il progetto riceve il repository e il messaggio.

**In locale**: apri una sessione di Claude Code nella cartella `Thesis Manager` e incolla il prompt.
È la strada più semplice per F1, perché da qui si provano subito installazione desktop, file locali e
browser integrato.
