# Pianificatore risorse — app Android

Versione Android del *Pianificatore risorse · Segnalamento* (strumento web v3.9).
Stesse funzioni e **stesso formato dati**: un file JSON salvato dallo strumento web si apre nell'app, e viceversa.

## Installazione

1. Copia `Pianificatore-Risorse-1.0.apk` sul telefono (oppure scaricalo da email, Drive, OneDrive…).
2. Aprilo dal telefono. Android chiede di consentire l'installazione da quella app (Files, Chrome, Gmail…): consentila e conferma **Installa**.
3. Play Protect può avvisare che l'app non è nota: scegli *Installa comunque*. È normale per le app che non arrivano dal Play Store.

Requisiti: Android 7.0 o successivo. L'app funziona senza connessione: librerie e caratteri sono già inclusi.

## Primo avvio

La schermata di benvenuto propone:

- **Collega la cartella del backup**: scegli la cartella dove tieni il file usato dallo strumento web (memoria del telefono, scheda SD, OneDrive, Drive…). L'app elenca i file `.json` che contiene. Scegli quello giusto e l'app lo carica.
- **Apri il file di backup (.json)**: scegli direttamente il file. Serve quando il servizio cloud non lascia scegliere una cartella: con OneDrive e Google Drive capita spesso.
- **Dati d'esempio** oppure **Inizia da zero**.

## Dove stanno i dati

- **Sul telefono**: salvataggio automatico a ogni modifica, nella memoria interna dell'app. L'app conserva anche fino a 20 *versioni locali*: una copia al giorno, più una prima di ogni ripristino o importazione. Le trovi in Menu ⋮ → *Versioni locali*.
- **Backup** (icona ☁︎ in alto): scrive nel file collegato lo stesso JSON dello strumento web.
  - *Backup automatico*: qualche secondo dopo l'ultima modifica, e quando chiudi l'app.
  - *Controllo all'avvio*: se il file è stato modificato altrove, per esempio dal PC, l'app chiede se caricarlo.
  - Se il file è cambiato altrove, l'app **non lo sovrascrive**: compare una barra arancione con *Carica il file* oppure *Sovrascrivi*.
  - Il pallino sull'icona ☁︎ indica lo stato: verde = salvato, giallo = in attesa, rosso = conflitto o errore, grigio = nessun backup collegato.

**Attenzione:** disinstallare l'app cancella i dati sul telefono. Tieni attivo il backup.

## Come si usa sul telefono

| Sezione | Cosa fa |
|---|---|
| **Lavagna** | *Griglia*: tocca una cella e scegli la squadra. In alto puoi attivare «Applica a tutti i giorni». Per assegnare in serie scegli un *pennello* nella barra in basso e tocca le celle; ritoccare una cella la svuota. *Per giorno*: squadre del giorno con avvisi (solo 1, competenza mancante) ed elenco dei tecnici. *Riepilogo*: indicatori e carico per tecnico. Toccando un nome apri la sua scheda. Sulle righe dei quadri, 👁 decide se il giorno compare nel poster. |
| **Impegni** | Griglia multi-settimana. Un tocco fa scorrere vuoto → G → N → G+N; tenendo premuto svuoti la cella. Con **✎ Trascina** riempi più giorni facendo scorrere il dito sulla riga. Il pulsante ⚙ apre le opzioni: settimane visibili, capacità giorno/notte, previsti. Toccando l'intestazione di una settimana la apri in Lavagna, o la crei se non c'è. |
| **Orizzonte** | Carico per tecnico su tutte le settimane e ore-uomo per finanziamento. |
| **Anagrafica** | Squadre della settimana (con «Eredita dalla settimana prec.»), Tecnici (con ricerca e chiamata diretta) e Quadri. Il tasto + aggiunge. |
| **Poster** | Responsabile, note, orientamento A3, supporto quadri. *Salva PDF*, *Condividi* (WhatsApp, email…) e *Stampa* con il servizio di stampa di Android. |

Settimane: tocca il riquadro «Sett. NN» in alto per elencarle, crearle (anche a una data precisa), cambiare il lunedì, segnare il weekend lavorativo o eliminarle.
Menu ⋮: esporta Excel, CSV e copia JSON, importa un JSON, versioni locali, nome del reparto, dati d'esempio.

Il tasto Indietro di Android chiude prima i pannelli, poi il pennello, poi torna alla Lavagna.

## Ricompilare l'APK

Il progetto è un'app Android nativa (Java) che mostra l'interfaccia in `app/src/main/assets/www` (HTML/JS). Requisiti: JDK 17+ e Android SDK (piattaforma 35).

```bash
cd pianificatore-android
./gradlew assembleRelease
```

L'APK si trova in `app/build/outputs/apk/release/`.

**Firma.** Gli aggiornamenti si installano sopra la versione precedente, senza perdere i dati, solo se sono firmati con la **stessa chiave**. Quindi:

- conserva in un posto sicuro `pianificatore-release.jks` e `keystore.properties`. Non metterli nel repository, che è pubblico;
- per compilare in locale, copia `keystore.properties` in questa cartella e correggi `storeFile` con il percorso del `.jks`;
- per far compilare GitHub (Actions → «APK Pianificatore» → *Run workflow*), aggiungi in *Settings → Secrets and variables → Actions* questi segreti:
  - `PR_KEYSTORE_BASE64`: il contenuto del `.jks` in base64 (`base64 -w0 pianificatore-release.jks`);
  - `PR_KEYSTORE_PASSWORD` e `PR_KEY_PASSWORD`: la password che trovi in `keystore.properties`;
  - `PR_KEY_ALIAS`: `pianificatore`.

  Senza questi segreti GitHub firma con una chiave di prova, e quell'APK non si installa sopra quello attuale.
