# Wishlist — Santino

Una wishlist personale, responsive, realizzata con **Vite e JavaScript vanilla**. Non ha server, database, servizi a pagamento o dipendenze runtime esterne.

## Avvio in locale

Prerequisito: Node.js 24 (oppure una versione supportata da Vite 8).

```bash
npm ci
npm run dev
```

Apri l'indirizzo localhost indicato da Vite.

```bash
npm test
npm run build
npm run preview
```

## Pubblicazione su GitHub Pages

1. Crea un repository GitHub (ad es. `onitnas/wishlist`) con branch `main`.
2. Estrai la cartella di progetto e pubblica il suo contenuto nel repository, compresa la cartella nascosta `.github`. Non caricare `node_modules`, `dist` o alcun token.
3. In **Settings → Pages → Build and deployment**, seleziona **GitHub Actions**.
4. Il workflow `.github/workflows/deploy.yml` installa le dipendenze, esegue i test, compila il sito e pubblica `dist` ad ogni push su `main`. Se il primo workflow non termina perché Pages non è configurato, attivalo e avvialo da **Actions → Deploy su GitHub Pages → Run workflow**.

Esempio da terminale, dopo aver creato il repository vuoto:

```bash
git init -b main
git add .
git commit -m "Initial wishlist"
git remote add origin https://github.com/onitnas/wishlist.git
git push -u origin main
```

Sostituisci proprietario e nome repository se sono diversi. Il sito sarà normalmente raggiungibile da `https://onitnas.github.io/wishlist/`. L'impostazione `base: './'` in Vite permette di servirlo sia sotto un percorso di progetto sia alla radice.

## Come funziona il JSON

Il file canonico è **`public/wishlist.json`**. La lista parte senza articoli; puoi aggiungerli dal sito oppure provare gli esempi facoltativi. Ogni articolo ha nome, categoria, prezzo facoltativo, priorità, stato, eventuale link, URL immagine e note.

Il sito salva ogni modifica nel browser tramite localStorage. Puoi importare o esportare l'intera lista dal menu JSON. Le modifiche locali sono private al browser/dispositivo e non diventano pubbliche automaticamente.

### Pubblicare le modifiche dal sito

GitHub Pages è statico: un browser non può modificare i file del repository senza autenticazione. Questa implementazione utilizza l'API Contents di GitHub; non è necessario un backend.

1. Crea un [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) con scadenza, limitato **esclusivamente al repository della wishlist**. Nelle autorizzazioni del repository assegna **Contents: Read and write**. Non servono autorizzazioni Workflow o accessi ad altri repository.
2. Apri **GitHub** nella barra superiore. Il proprietario e repository vengono inferiti dal dominio `*.github.io`, oppure possono essere specificati a mano. Il branch predefinito è `main` e il file `public/wishlist.json`.
3. Incolla il token nel campo apposito e seleziona **Connetti**. Il token rimane nella memoria JavaScript della sessione: non è salvato in localStorage, nel JSON, nei cookie o nel repository. Dopo il reload bisogna collegarsi nuovamente per pubblicare.
4. Aggiungi, modifica, elimina o segna acquistati gli articoli. Premi **Pubblica modifiche**: il sito crea un commit contenente il nuovo JSON. GitHub Actions ridistribuisce il sito. Il sito legge anche il JSON remoto quando disponibile, senza aspettare necessariamente il deploy.
5. Da un altro dispositivo puoi utilizzare **Carica JSON** per recuperare la versione pubblicata. L'app non sovrascrive una modifica concorrente su GitHub: ogni aggiornamento invia lo SHA della versione letta. In caso di conflitto, esporta prima il backup locale e carica la versione GitHub aggiornata.

**Importante:** il token non deve mai essere inserito in `config.json`, in variabili Vite, in un commit o condiviso. Il contenuto pubblicato su un normale sito GitHub Pages è visibile a chiunque abbia l'URL; evita dati, link o note riservate. Le immagini inserite come URL possono dipendere dalla disponibilità del sito che le ospita. Il token è gestito dal sito aperto nel browser: usa solo una copia del sito di cui controlli il codice.

Per un dominio personalizzato, puoi impostare proprietario e repository in `public/config.json` (non contiene segreti). Se utilizzi un branch diverso, modifica anche il trigger del workflow di deploy.

## Struttura

```
.github/workflows/deploy.yml   Deploy automatico su Pages
public/wishlist.json           Dati pubblicati
public/config.json             Configurazione GitHub (facoltativa)
src/main.js                    Interfaccia e gestione dati
src/model.js                   Modello, validazione, filtri
src/github.js                  Lettura e aggiornamento API GitHub
src/style.css                  Layout responsive
tests/                        Test del modello e dell'API GitHub simulata
vite.config.js                 Configurazione Vite
```
