import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

export const it: ErrorCopy = {
  failure: {
    unauthenticated: { title: "Disconnesso", detail: "Questa sessione non è più attiva. Accedi di nuovo per continuare." },
    unreachable: { title: "Gateway non raggiungibile" },
    forbidden: {
      "no-organization": {
        title: "Ancora nessuno spazio di lavoro",
        detail: "Questo account non appartiene a nessuno spazio di lavoro. Creane uno per collegare un numero WhatsApp, o chiedi a un admin di invitarti nel suo.",
      },
      "select-organization": {
        title: "Scegli uno spazio di lavoro",
        detail: "Fai parte di più spazi di lavoro e questa sessione non ne ha scelto nessuno. Scegli quello in cui vuoi lavorare.",
      },
      "not-a-member": {
        title: "Non è il tuo spazio di lavoro",
        detail: "Questa sessione non fa parte dello spazio di lavoro richiesto. Accedi con l'account che ne fa parte, o chiedi un invito a un admin.",
      },
      "missing-permission": {
        title: "Non disponibile per il tuo ruolo",
        detail: "Il tuo ruolo in questo spazio di lavoro non lo consente. Chiedi a un proprietario o a un admin di ampliarlo.",
      },
      "totp-required": {
        title: "Configura la verifica in due passaggi",
        detail: "Questa azione è protetta. Configura la verifica in due passaggi nelle Impostazioni, poi riprova.",
      },
      "reauth-required": {
        title: "Conferma che sei tu",
        detail: "Questa azione chiede di nuovo il tuo codice di verifica. Riprova e conferma quando richiesto.",
      },
      "workspace-changed": { title: "Spazio di lavoro cambiato", detail: "Hai cambiato spazio di lavoro in un'altra scheda. Ricarica questa pagina." },
      other: { title: "Non consentito" },
    },
  },

  readiness: {
    "no-public-origin": "Questo gateway non è ancora pronto per collegare numeri: non ha un indirizzo pubblico. Chiedi a chi lo gestisce.",
    "account-inactive": "L'account di questo spazio di lavoro non è attivo, quindi non si possono collegare numeri.",
  },

  connect: {
    failures: {
      state: "Il tentativo di collegamento è scaduto prima della risposta di Meta. Ricomincia.",
      denied: "Meta ha chiuso il collegamento prima di aggiungere un numero. Qui non è cambiato nulla.",
      owned:
        "Questo account WhatsApp Business è già collegato a un altro spazio di lavoro Eccos. Qui non è stato aggiunto nulla. Se è della tua attività, chiedi a un admin di quello spazio di invitarti.",
      no_waba: "Questo accesso a Meta non ha ancora un account WhatsApp Business. Creane uno, poi collega di nuovo.",
      subscription_required: "Questo spazio di lavoro non può aggiungere nuovi numeri, quindi quelli nuovi sono stati esclusi.",
      failed: "Non è stato possibile completare il collegamento. Riprova.",
    },
    subscriptionRequired: "Per aggiungere un nuovo numero serve un abbonamento attivo, quindi quelli nuovi sono stati esclusi.",
    openBilling: "Apri fatturazione",
    skipped: (count: number) =>
      plural("it", count, {
        one: "1 account WhatsApp Business è stato saltato: è già collegato a un altro spazio di lavoro Eccos.",
        other: `${count} account WhatsApp Business sono stati saltati: sono già collegati a un altro spazio di lavoro Eccos.`,
      }),
    ownedByYourWorkspace: (name: string) =>
      `Questo account WhatsApp Business è già collegato al tuo spazio di lavoro «${name}». Qui non è stato aggiunto nulla. Apri quello spazio per usare il numero.`,
    cancelled: "La finestra di Meta è stata chiusa prima di collegare un numero. Non è cambiato nulla. Ricomincia quando vuoi.",
    cancelledAtQr:
      "La finestra di Meta è stata chiusa al passaggio del codice QR. Non è cambiato nulla. Se Meta ha detto che il numero non ha attività, usalo nell'app WhatsApp Business per circa una settimana, poi riprova.",
    popupBlocked: (host: string) =>
      `Il browser ha bloccato la finestra di Meta. Clicca l'icona del popup bloccato a destra della barra degli indirizzi (o apri il lucchetto, poi Impostazioni sito), consenti i popup per ${host}, poi clicca di nuovo.`,
    popupHint: (host: string) =>
      `Non vedi la finestra di Meta? Potrebbe essere dietro questa. Se non si è aperto nulla, consenti i popup per ${host} e ricomincia.`,
    notPrepared: "Non è stato possibile preparare il collegamento. Chiudi la finestra di Meta e ricomincia.",
    closeAndRetry: "Chiudi la finestra di Meta e riprova.",
    sdkRequired:
      "Per collegare un numero che è già sull'app WhatsApp Business serve lo script di Meta, che non si è caricato. Controlla se hai un blocco o un'estensione e riprova. Non usare l'altra opzione: toglierebbe il numero dall'app.",
    unexpected: (detail: string) => `Qualcosa è andato storto (${detail}). Riprova.`,
  },

  send: {
    subscription_required: {
      title: "Gli invii sono in pausa",
      detail: "Questo spazio di lavoro non ha un abbonamento attivo, quindi non è stato inviato nulla. Riattivalo in Impostazioni, sotto Fatturazione.",
    },
    rate_limited: {
      title: "Limite di invio raggiunto",
      detail: "Questo spazio di lavoro ha raggiunto il limite di invio. È condiviso con l'API, quindi aspetta un momento e riprova.",
    },
    no_phone: {
      title: "Numero non più disponibile",
      detail: "Quel numero non è più registrato su questo account WhatsApp Business. Ricarica la pagina e scegline un altro.",
    },
    recipient_not_allowlisted: {
      title: "Destinatario non consentito",
      detail:
        "Questo destinatario non è nell'elenco consentito del numero di prova. Aggiungilo in WhatsApp > Configurazione API nell'App Dashboard di Meta e riprova.",
    },
    template_not_found: {
      title: "Modello non disponibile",
      detail: "Meta non ha una traduzione approvata di questo modello nella lingua scelta. Controlla il suo stato in WhatsApp Manager.",
    },
    in_progress: {
      title: "Invio non confermato",
      detail: "Un tentativo precedente di questo invio non è stato confermato e potrebbe essere già partito. Controlla la conversazione prima di inviare di nuovo.",
    },
    unknown: {
      title: "Invio non confermato",
      detail: "Meta non ha confermato questo invio, quindi potrebbe essere già partito. Controlla la conversazione prima di inviare di nuovo.",
    },
    key_reused: {
      title: "Invio non ripetuto",
      detail: "Questo invio è già stato usato per un altro messaggio. Ricarica la pagina e riprova.",
    },
    parameter_mismatch: {
      title: "I parametri non corrispondono",
      detail: "Meta si aspettava altri parametri per questo modello. Il contenuto approvato potrebbe essere cambiato dal caricamento della pagina.",
    },
    window_closed: {
      title: "Fuori dalla finestra di 24 ore",
      detail: "WhatsApp consente testo libero solo entro 24 ore dall'ultimo messaggio del cliente. Invia invece un modello approvato.",
    },
    graph: { title: "Meta ha rifiutato l'invio", detail: "Meta ha rifiutato il messaggio senza dire perché." },
  },
};
