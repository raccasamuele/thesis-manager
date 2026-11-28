# Changelog

Formato ispirato a [Keep a Changelog](https://keepachangelog.com/it/1.1.0/).

## [1.0.0] — 2026-11-28 · F6 «Rilascio»

Prima versione pubblica. Raccoglie F1–F5: tesi, fonti con citazioni verificate, revisione e
assistente, relatore, dati tecnici e discussione.

### Aggiunto
- Pagina di presentazione e istruzioni su [raccasamuele.it/tesi](https://raccasamuele.it/tesi/),
  con il link in Impostazioni → Diagnostica insieme a come aggiornare senza perdere i dati.
- Release su GitHub: al tag `vX.Y.Z` un workflow esegue test e build, controlla che la versione
  del manifest coincida col tag e allega `thesis-manager.html` alla release. CI su ogni PR.
- Procedura della prova di portabilità in `docs/PROVA-PORTABILITA.md`.

### Modificato
- README riscritto per chi installa: requisiti, quattro passi, tabella dei permessi,
  aggiornamento, privacy e sezione in inglese.

## [0.7.0] — 2026-11-27 · F5 «Dati e discussione»

### Aggiunto
- Sezione Dati tecnici (G D): glossario di simboli (grandezza, unità, dimensione calcolata) e di
  sigle, in `project/glossary/<id>`. Claude propone le voci dal testo dei capitoli; il codice
  controlla che ogni simbolo compaia davvero nel testo e le voci si confermano una per una.
  L'elenco dei simboli e delle sigle si copia o si scarica in Markdown.
- Controlli dimensionali senza IA: unità SI con prefissi, potenze e unità composte (kWh, W/(m²·K),
  €/kWh…); formule in `project/formulas/<id>` controllate membro per membro, con somme tra
  grandezze diverse, argomenti di exp/ln/sin non adimensionali e simboli mancanti dal glossario.
- Unità nel testo: scritture sbagliate («kw», «Kg», «mq»), numero attaccato all'unità («12kW») e
  la stessa unità scritta in modi diversi («kWh» e «kW·h»). Riquadro «Dati tecnici» nel capitolo
  con simboli usati, formule e problemi delle unità.
- Sezione Discussione (G C): scaletta della presentazione divisa per minuti in proporzione alle
  parole dei capitoli e prova a tempo (Spazio per la parte successiva); domande probabili della
  commissione proposte da Claude a partire dalla struttura e dai punti deboli della revisione;
  prove di risposta a voce (dettatura) o per iscritto, a tempo, con le domande lette ad alta
  voce, statistiche del codice (durata, parole al minuto, intercalari) e commento di Claude.
  Domande in `project/defenseQ/<id>`, impostazioni in `project/meta/defense`.
- Nuove capability facoltative: `dictation` e `tts`.

## [0.6.0] — 2026-11-27 · F4 «Relatore»

### Aggiunto
- Sezione Relatore (G L): incontri con data, ora, modalità, argomenti, appunti, decisioni e azioni,
  salvati in `project/meetings/<id>`, nel backup e nell'eliminazione della tesi.
- Briefing prima dell'incontro: i fatti li calcola il codice (parole scritte dall'incontro
  precedente, capitoli, commenti aperti, attività completate e in ritardo, azioni non chiuse,
  segnalazioni, fonti nuove); Claude aggiunge solo i punti da discutere, in stile «suggerimento».
  Si copia, si scarica in Markdown o diventa un Google Doc nuovo su azione esplicita.
- Appunti disordinati → decisioni, azioni (con capitolo e scadenza) e dubbi aperti: la proposta di
  Claude si rivede nel dialogo prima di salvare; le azioni scelte diventano attività del Piano.
- Azioni concordate ancora aperte in evidenza; incontri futuri tra le scadenze della Home e avviso
  nei tre giorni prima.
- Condivisione in sola lettura con il relatore: istantanea in `shared/status` (regola db: lettura
  per chi vede l'app, scrittura solo del proprietario) con titolo, capitoli, stato, parole,
  avanzamento, prossimo incontro e, a scelta, decisioni e azioni. Mai testo della tesi, appunti,
  fonti o segnalazioni. Chi apre l'app senza esserne il proprietario vede solo questo riepilogo.

## [0.5.0] — 2026-11-27 · F3 «Assistente e scrittura»

### Aggiunto
- Pannello dell'assistente apribile da ogni schermata (Ctrl/⌘+I o palette), che sa quale
  schermata e quale capitolo sono aperti. «Chiedi»: risposte con strumenti che leggono capitoli,
  segnalazioni, attività e fonti (citate con autore e pagina).
- Scrittura assistita: scaletta del capitolo, «Migliora il mio testo» con le differenze parola per
  parola, bozza con i segnaposto `[DATO MANCANTE]` e `[FONTE?]` evidenziati e contati. Niente dati né
  riferimenti inventati; le proposte si copiano, l'app non scrive nella tesi.
- Riquadro «Affermazioni e fonti» nel capitolo: Claude individua le affermazioni che richiedono una
  fonte e propone fonti della biblioteca; il codice verifica l'affermazione nel testo e il passaggio
  nel PDF della fonte (una fonte senza passaggio ritrovato resta «da verificare»). Salvato in
  `project/claims/<capitolo>`, nel backup e nell'eliminazione della tesi.
- Registro d'uso dell'IA completo (revisioni, assistente, scrittura, mappa delle fonti) ed
  esportabile in Markdown dal pannello o copiabile dalla palette.

## [0.4.0] — 2026-11-27 · F3 «Revisione»

### Aggiunto
- Sezione Revisione (G R): Claude rilegge uno o più capitoli e segnala solo i passaggi con un
  problema, per tipo (linguistica, struttura, tecnica, coerenza, citazioni, linee guida) e gravità.
- Ogni segnalazione separa il passaggio dal testo (verificato alla lettera dal codice, altrimenti
  dichiarato «non ritrovato»), l'interpretazione di Claude e la proposta, che si copia e si applica
  a mano nel documento: l'app non scrive mai nella tesi.
- Stati da valutare, accettata, rifiutata, risolta, con storico. Le segnalazioni rifiutate non
  vengono riproposte. «Passaggio cambiato» quando il paragrafo è stato modificato dopo la revisione.
- Revisione incrementale: a ogni avvio rilegge solo i paragrafi nuovi o modificati per i tipi scelti
  (impronte dei paragrafi in `project/reviews/<capitolo>`), a lotti in coda sequenziale, con stima
  prima dell'avvio, interruzione e ripresa. La revisione tecnica usa il livello `complex`.
- Linee guida dell'ateneo o del relatore salvate per le revisioni successive.
- Riquadro Revisione nel capitolo, passaggi segnalati evidenziati nel testo, avviso in Home per le
  segnalazioni gravi da valutare, comando «Avvia una revisione» nella palette.
- Tastiera sulle schede: J/K, A accetta, R risolta, X rifiuta, U riapri, C copia la proposta.
- Segnalazioni e memoria della revisione entrano nel backup e nell'eliminazione della tesi; ogni
  revisione finisce nel registro d'uso dell'IA.

### Cambiato
- Budget del file distribuito portato da 300 a 380 KB.

## [0.3.1] — 2026-11-27 · Elimina la tesi

### Aggiunto
- Impostazioni → «Elimina la tesi»: cancella dal database dell'app capitoli, attività, materiali,
  fonti (con il testo delle pagine), istantanee, storico, registro dell'IA e impostazioni.
  Conferma scrivendo il titolo della tesi, backup proposto prima. Drive e computer non vengono
  toccati. Dopo l'eliminazione l'app torna alla configurazione guidata.

## [0.3.0] — 2026-11-27 · F2 «Fonti» e «Sto iniziando la tesi»

### Aggiunto
- Sezione Fonti: biblioteca con ricerca e filtri (stato di lettura, capitolo, tipo), selezione
  multipla, collegamento ai capitoli (anche nel pannello «Fonti» del capitolo).
- Aggiunta da PDF su Drive o sul computer, da DOI (Crossref), dai registri (OpenAlex) o a mano.
  Metadati con l'origine dichiarata: da registro (verificati) o dal documento/a mano (non verificati).
- Testo dei PDF pagina per pagina con pdf.js 3.11.174 da cdnjs, salvato a blocchi sotto 200 KB;
  DOI trovato nel testo e verificato con Crossref; unione automatica con la fonte dallo stesso DOI.
- Scheda di Claude (domanda, metodo, dati, risultati, limiti, utilità per la tesi) con citazioni
  letterali verificate dal codice: «verificata», «trovata su un'altra pagina», «non trovata».
- Pagine scansionate trascritte da Claude dalle immagini (dichiarato `sample.images`), segnate come tali.
- «Chiedi alla biblioteca»: Claude risponde con strumenti che cercano e leggono le pagine, cita
  autore e pagina e mostra le pagine lette.
- Confronto tra fonti dalle schede (copia come tabella, CSV su Drive o sul computer).
- Esportazione BibTeX e RIS: copia, file nuovo su Drive, download (ripiego su .txt se l'estensione
  è rifiutata).
- Pagina «Sto iniziando la tesi»: proposta di indice, domande e ricerche; fonti dai registri;
  piano a ritroso calcolato dal codice; attività nel Piano; documento nuovo su Drive con l'indice.
- Registro d'uso dell'IA (`project/aiLog/<mese>`) con riepilogo in Impostazioni.
- Fonti, registro e avvio entrano nel backup.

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
