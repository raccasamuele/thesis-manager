# Prova di portabilità (T11)

Obiettivo di F6: **una persona esterna installa la sua copia seguendo solo la pagina
[raccasamuele.it/tesi](https://raccasamuele.it/tesi/)**, senza aiuto e senza questo repository.

## Chi la fa

Una persona con un proprio account claude.ai (non l'account di chi sviluppa) e l'app desktop di
Claude. Meglio se non ha mai visto l'app. Chi sviluppa osserva e non suggerisce: ogni domanda che
la persona fa è un difetto della pagina.

## Passi da osservare

| # | Passo | Esito atteso | Esito | Note |
|---|---|---|---|---|
| 1 | Dalla pagina scarica `thesis-manager.html` | Il file arriva intero (circa 420 KB) | | |
| 2 | Collega Google Drive (facoltativo) | Il connettore risulta collegato in claude.ai | | |
| 3 | Nell'app desktop allega il file e incolla il prompt della pagina | Claude legge il manifest e pubblica un nuovo artifact con tutte le capability e le due regole del db | | |
| 3b | Stesso passo dalla chat di claude.ai nel browser | Come sopra (da verificare: è la domanda aperta di T11) | | |
| 4 | Apre il link e installa come app | Finestra propria con l'icona arancione | | |
| 5 | Procedura guidata con un documento di prova | Capitoli e parole letti; nessun errore in Diagnostica | | |
| 6 | Una funzione con Claude (per esempio «Suggerisci le priorità») | Chiede il consenso una volta, poi risponde | | |
| 7 | Impostazioni → Diagnostica | Ogni capability è «disponibile» o spiega perché manca | | |
| 8 | Scarica un backup | Il file JSON arriva | | |
| 9 | Aggiornamento: allega di nuovo il file e chiede di aggiornare allo stesso indirizzo | Stesso link, dati ancora presenti | | |

## Cosa annotare

- Tempo totale dal primo clic sulla pagina all'app aperta.
- Ogni punto in cui la persona si ferma o chiede.
- Le capability che Claude ha dichiarato davvero (si vedono nel menu Permessi dell'artifact):
  devono coincidere con il manifest.
- Se Claude ha modificato il file prima di pubblicarlo (non deve).

## Dopo la prova

Correggere la pagina o il README dove la persona si è fermata, segnare T11 in PLAN.md (§4) e
passare la scheda del portale da `in-arrivo` a `online`.
