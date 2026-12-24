import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

const CREDIT_LINE: ErrorCopy["meta"]["codes"]["10"] = {
  title: "Invii non disponibili per questo numero",
  detail:
    "Meta non consente di inviare da questo numero, di solito perché è ancora collegato il metodo di pagamento di un fornitore precedente.",
  action: { label: "Numeri: Come risolvere", to: "numbers" },
};

const WINDOW_CLOSED: ErrorCopy["send"]["window_closed"] = {
  title: "Fuori dalla finestra di 24 ore",
  detail:
    "Sono passate più di 24 ore dall'ultimo messaggio del cliente, quindi si può inviare solo un modello approvato.",
};

const TEMPLATE_NOT_FOUND: ErrorCopy["send"]["template_not_found"] = {
  title: "Modello non disponibile",
  detail:
    "Il modello non ha una versione approvata in questa lingua.",
  action: { label: "Vai a Modelli", to: "templates" },
};

export const it: ErrorCopy = {
  failure: {
    unauthenticated: {
      title: "Disconnesso",
      detail:
        "Questa sessione non è più attiva. Accedi di nuovo per continuare.",
    },
    unreachable: { title: "Gateway non raggiungibile" },
    forbidden: {
      "no-organization": {
        title: "Ancora nessuno spazio di lavoro",
        detail:
          "Questo account non appartiene a nessuno spazio di lavoro. Creane uno per collegare un numero WhatsApp, o chiedi a un admin di invitarti nel suo.",
      },
      "select-organization": {
        title: "Scegli uno spazio di lavoro",
        detail:
          "Fai parte di più spazi di lavoro e questa sessione non ne ha scelto nessuno. Scegli quello in cui vuoi lavorare.",
      },
      "not-a-member": {
        title: "Non è il tuo spazio di lavoro",
        detail:
          "Questa sessione non fa parte dello spazio di lavoro richiesto. Accedi con l'account che ne fa parte, o chiedi un invito a un admin.",
      },
      "missing-permission": {
        title: "Non disponibile per il tuo ruolo",
        detail:
          "Il tuo ruolo in questo spazio di lavoro non lo consente. Chiedi a un proprietario o a un admin di ampliarlo.",
      },
      "reauth-required": {
        title: "Conferma che sei tu",
        detail:
          "Questa azione chiede di nuovo il tuo codice di verifica. Riprova e conferma quando richiesto.",
      },
      "workspace-changed": {
        title: "Spazio di lavoro cambiato",
        detail:
          "Hai cambiato spazio di lavoro in un'altra scheda. Ricarica questa pagina.",
      },
      other: { title: "Non consentito" },
    },
  },

  readiness: {
    "no-public-origin":
      "Questo gateway non è ancora pronto per collegare numeri: non ha un indirizzo pubblico. Chiedi a chi lo gestisce.",
    "account-inactive":
      "L'account di questo spazio di lavoro non è attivo, quindi non si possono collegare numeri.",
  },

  connect: {
    failures: {
      state:
        "Il tentativo di collegamento è scaduto prima della risposta di Meta. Ricomincia.",
      denied:
        "Meta ha chiuso il collegamento prima di aggiungere un numero. Qui non è cambiato nulla.",
      owned:
        "Questo account WhatsApp Business è già collegato a un altro spazio di lavoro Eccos. Qui non è stato aggiunto nulla. Se è della tua attività, chiedi a un admin di quello spazio di invitarti.",
      no_waba:
        "Questo accesso a Meta non ha ancora un account WhatsApp Business. Creane uno, poi collega di nuovo.",
      subscription_required:
        "Questo spazio di lavoro non può aggiungere nuovi numeri, quindi quelli nuovi sono stati esclusi.",
      failed: "Non è stato possibile completare il collegamento. Riprova.",
    },
    subscriptionRequired:
      "Per aggiungere un nuovo numero serve un abbonamento attivo, quindi quelli nuovi sono stati esclusi.",
    openBilling: "Apri fatturazione",
    skipped: (count: number) =>
      plural("it", count, {
        one: `${count} account WhatsApp Business è stato saltato: è già collegato a un altro spazio di lavoro Eccos.`,
        other: `${count} account WhatsApp Business sono stati saltati: sono già collegati a un altro spazio di lavoro Eccos.`,
      }),
    ownedByYourWorkspace: (name: string) =>
      `Questo account WhatsApp Business è già collegato al tuo spazio di lavoro «${name}». Qui non è stato aggiunto nulla. Apri quello spazio per usare il numero.`,
    cancelled:
      "La finestra di Meta è stata chiusa prima di collegare un numero. Non è cambiato nulla. Ricomincia quando vuoi.",
    cancelledAtQr:
      "La finestra di Meta è stata chiusa al passaggio del codice QR. Non è cambiato nulla. Se Meta ha detto che il numero non ha attività, usalo nell'app WhatsApp Business per circa una settimana, poi riprova.",
    popupBlocked: (host: string) =>
      `Il browser ha bloccato la finestra di Meta. Clicca l'icona del popup bloccato a destra della barra degli indirizzi (o apri il lucchetto, poi Impostazioni sito), consenti i popup per ${host}, poi clicca di nuovo.`,
    popupHint: (host: string) =>
      `Non vedi la finestra di Meta? Potrebbe essere dietro questa. Se non si è aperto nulla, consenti i popup per ${host} e ricomincia.`,
    notPrepared:
      "Non è stato possibile preparare il collegamento. Chiudi la finestra di Meta e ricomincia.",
    closeAndRetry: "Chiudi la finestra di Meta e riprova.",
    sdkRequired:
      "Per collegare un numero che è già sull'app WhatsApp Business serve lo script di Meta, che non si è caricato. Controlla se hai un blocco o un'estensione e riprova. Non usare l'altra opzione: toglierebbe il numero dall'app.",
    unexpected: (detail: string) =>
      `Qualcosa è andato storto (${detail}). Riprova.`,
  },

  send: {
    subscription_required: {
      title: "Invii in pausa",
      detail:
        "Questo spazio di lavoro non ha un abbonamento attivo e il messaggio non è stato inviato.",
      action: { label: "Riattiva l'abbonamento", to: "billing" },
    },
    account_suspended: {
      title: "Spazio di lavoro sospeso",
      detail: "Eccos ha sospeso questo spazio di lavoro e il messaggio non è stato inviato.",
      action: { label: "Contatta il supporto", to: "support" },
    },
    waba_suspended: {
      title: "Account WhatsApp Business sospeso",
      detail:
        "Eccos ha sospeso questo account WhatsApp Business e il messaggio non è stato inviato. Gli altri account dello spazio di lavoro non sono interessati.",
      action: { label: "Contatta il supporto", to: "support" },
    },
    rate_limited: {
      title: "Limite di invii raggiunto",
      detail:
        "Lo spazio di lavoro ha raggiunto il limite di invii, condiviso con l'API. Il messaggio non è stato inviato; riprova tra qualche minuto.",
    },
    no_phone: {
      title: "Numero non disponibile",
      detail:
        "Questo numero non è più registrato nell'account WhatsApp Business. Ricarica la pagina e seleziona un altro numero.",
      action: { label: "Vai a Numeri", to: "numbers" },
    },
    recipient_not_allowlisted: {
      title: "Destinatario non autorizzato",
      detail:
        "I numeri di prova di Meta inviano solo a destinatari autorizzati. Puoi aggiungerlo in WhatsApp > Configurazione API.",
      action: { label: "Apri l'App Dashboard", to: "meta-apps" },
    },
    template_not_found: TEMPLATE_NOT_FOUND,
    in_progress: {
      title: "Invio in attesa di conferma",
      detail:
        "Un tentativo precedente di questo invio non è stato confermato ed è possibile che il messaggio sia già stato inviato. Controlla la conversazione prima di reinviarlo.",
    },
    unknown: {
      title: "Invio in attesa di conferma",
      detail:
        "Meta non ha confermato l'invio ed è possibile che il messaggio sia già stato inviato. Controlla la conversazione prima di reinviarlo.",
    },
    key_reused: {
      title: "Invio duplicato",
      detail:
        "Questo invio è già stato usato per un altro messaggio. Ricarica la pagina e invialo di nuovo.",
    },
    parameter_mismatch: {
      title: "Parametri del modello non corretti",
      detail:
        "I valori inviati non corrispondono al modello approvato, che potrebbe essere cambiato. Ricarica la pagina e invialo di nuovo.",
      action: { label: "Vai a Modelli", to: "templates" },
    },
    window_closed: WINDOW_CLOSED,
    graph: {
      title: "Impossibile inviare il messaggio",
      detail:
        "Meta non ha indicato il motivo. Se il problema persiste, contatta il supporto di Eccos.",
      action: { label: "Contatta il supporto", to: "support" },
    },
  },

  createTemplate: {
    name_taken: {
      title: "Nome già in uso",
      detail:
        "Esiste già un modello con questo nome in questa lingua. Scegli un altro nome, oppure gestisci quello esistente in WhatsApp Manager.",
    },
    invalid: {
      title: "Meta ha rifiutato il modello",
      detail:
        "Qualcosa nel nome, nella lingua o nel testo non rispetta le regole di formato di Meta.",
    },
    rate_limited: {
      title: "Limite di creazione raggiunto",
      detail:
        "Meta sta limitando la creazione di modelli per questo account. Aspetta qualche minuto e riprova.",
    },
    sample_unavailable: {
      title: "Carica di nuovo il file dell'intestazione",
      detail: "Meta non ha restituito il campione usato da questo modello. Scegli di nuovo il file nell'intestazione e invialo.",
    },
    graph: {
      title: "Meta ha rifiutato il modello",
      detail: "Meta ha rifiutato il modello senza dire perché.",
    },
  },

  editTemplate: {
    not_found: {
      title: "Modello non trovato",
      detail:
        "Questa traduzione non è più in questo account WhatsApp Business. Ricarica l'elenco e riprova.",
    },
    invalid: {
      title: "Meta ha rifiutato la modifica",
      detail:
        "Il contenuto non rispetta le regole di formato di Meta, oppure il modello non è modificabile in questo momento. Si possono modificare solo i modelli approvati, rifiutati o in pausa.",
    },
    rate_limited: {
      title: "Troppe richieste",
      detail:
        "Meta sta limitando le modifiche ai modelli per questo account. Aspetta qualche minuto e riprova.",
    },
    sample_unavailable: {
      title: "Carica di nuovo il file dell'intestazione",
      detail: "Meta non ha restituito il campione usato da questo modello. Scegli di nuovo il file nell'intestazione e invialo.",
    },
    graph: {
      title: "Meta ha rifiutato la modifica",
      detail: "Meta ha rifiutato la modifica senza dire perché.",
    },
  },

  tokenConnect: {
    foreign_app: {
      title: "Questo token è stato emesso da un'altra app",
      detail:
        "Meta permette a un'app di ispezionare solo i token emessi da lei, e questo viene da un'altra app. Per collegare un numero della tua azienda, usa Collega con Meta nella pagina Numeri.",
    },
    invalid_token: {
      title: "Meta non accetta più questo token",
      detail:
        "È scaduto o è stato revocato. Il token di prova dell'App Dashboard dura circa un giorno: copiane uno nuovo e incollalo qui.",
    },
    no_waba: {
      title: "Nessun account WhatsApp indicato",
      detail:
        "Meta non ha detto a quale account WhatsApp Business arriva questo token. Non è stato collegato nulla. Inserisci l'id dell'account e a Meta verrà chiesto se questo token può leggerlo.",
    },
    no_access: {
      title: "Questo token non può leggere quell'account",
      detail: (metaSaid: string | null) =>
        `Meta non ha permesso a questo token di leggere l'account WhatsApp Business che hai indicato. Controlla l'id e che l'account sia assegnato all'utente di sistema del token con i permessi WhatsApp.${metaSaid ? ` Meta ha detto: ${metaSaid}` : ""}`,
    },
    no_phone: {
      title: "Nessun numero su quell'account",
      detail:
        "Meta ha permesso a questo token di leggere l'account WhatsApp Business che hai indicato, ma non ha nessun numero di telefono. Aggiungine uno in WhatsApp Manager, poi collega di nuovo.",
    },
    multiple: {
      title: "Più di un account",
      detail:
        "Questo token arriva a più account WhatsApp Business. Scegli quello da collegare: non è stato collegato nulla.",
    },
    owned: {
      title: "Già collegato altrove",
      detail:
        "Questo account WhatsApp Business appartiene a un altro spazio di lavoro Eccos. Va scollegato lì prima di poterlo collegare qui.",
    },
    subscription_required: {
      title: "Nessun nuovo numero",
      detail:
        "Questo spazio di lavoro non può aggiungere nuovi numeri, quindi non è stato collegato nulla.",
    },
    failed: {
      title: "Meta ha rifiutato il collegamento",
      detail: "Meta ha rifiutato il collegamento senza dire perché.",
    },
  },

  meta: {
    codes: {
      "131047": WINDOW_CLOSED,
      "131026": {
        title: "Il destinatario non può ricevere messaggi",
        detail:
          "Il numero non ha WhatsApp, usa una versione vecchia o non ha accettato i termini attuali. Il cliente può aggiornare l'app e scrivere per primo a questo numero.",
      },
      "131049": {
        title: "Messaggio non consegnato da Meta",
        detail:
          "Meta limita i messaggi di marketing che ogni cliente riceve e non ha consegnato questo. Ti consigliamo di non reinviarlo subito e di riprovare più tardi.",
      },
      "131050": {
        title: "Il cliente non riceve messaggi di marketing",
        detail:
          "Il cliente ha disattivato i messaggi di marketing della tua azienda, quindi non è possibile inviargli questo tipo di modelli.",
      },
      "131051": {
        title: "Tipo di messaggio non supportato",
        detail:
          "WhatsApp non supporta questo tipo di messaggio. Invialo in un formato compatibile.",
      },
      "131053": {
        title: "Impossibile caricare il file",
        detail:
          "Meta non è riuscita a elaborare l'allegato. Verifica che formato e dimensione siano compatibili con WhatsApp e invialo di nuovo.",
      },
      "131056": {
        title: "Troppi messaggi a questo cliente",
        detail:
          "Sono stati inviati troppi messaggi a questo cliente in poco tempo. Aspetta qualche minuto prima di scrivergli di nuovo; gli altri clienti non sono interessati.",
      },
      "130429": {
        title: "Limite di velocità raggiunto",
        detail:
          "Il numero ha superato il limite di messaggi al secondo di Meta. Aspetta qualche secondo e invia di nuovo il messaggio.",
      },
      "10": CREDIT_LINE,
      "2593184": CREDIT_LINE,
      "131005": {
        title: "Invii non disponibili per questo numero",
        detail:
          "Meta ha negato il permesso di invio per questo numero. La ricezione dei messaggi continua a funzionare. Per ripristinare gli invii, contatta il supporto di Eccos.",
        action: { label: "Contatta il supporto", to: "support" },
      },
      "131042": {
        title: "Problema con il metodo di pagamento",
        detail:
          "Meta non è riuscita ad addebitare il metodo di pagamento di questo account WhatsApp Business.",
        action: { label: "Apri i pagamenti Meta", to: "meta-billing" },
      },
      "131031": {
        title: "Account bloccato da Meta",
        detail:
          "Meta ha bloccato questo account WhatsApp Business per una possibile violazione delle sue norme. Puoi vedere il motivo e richiedere una revisione.",
        action: { label: "Apri WhatsApp Manager", to: "meta-account" },
      },
      "368": {
        title: "Account limitato da Meta",
        detail:
          "Meta ha limitato questo account per una violazione delle sue norme. Puoi vedere il motivo e la durata.",
        action: { label: "Apri WhatsApp Manager", to: "meta-account" },
      },
      "132000": {
        title: "Parametri del modello non corretti",
        detail:
          "Mancano dei valori o non corrispondono alle variabili del modello approvato. Controlla il modello e invia tutti i valori richiesti.",
        action: { label: "Vai a Modelli", to: "templates" },
      },
      "132001": TEMPLATE_NOT_FOUND,
      "132015": {
        title: "Modello in pausa",
        detail:
          "Meta ha messo in pausa questo modello per la sua bassa qualità. Puoi modificarlo e inviarlo di nuovo quando Meta lo approva.",
        action: { label: "Vai a Modelli", to: "templates" },
      },
      "132016": {
        title: "Modello disattivato",
        detail:
          "Meta ha disattivato questo modello in modo definitivo dopo diverse pause. È necessario creare un nuovo modello con un contenuto diverso.",
        action: { label: "Vai a Modelli", to: "templates" },
      },
    },
    unknown: {
      title: "Impossibile inviare il messaggio",
      noDescription: "La console non ha ancora una descrizione per questo codice.",
      noReason: "Meta non ha indicato il motivo.",
      action: { label: "Contatta il supporto", to: "support" },
    },
    supportSubject: (code: string | null, phoneNumberId: string | null) =>
      `Errore di invio${code ? ` ${code}` : ""}${phoneNumberId ? `, numero ${phoneNumberId}` : ""}`,
  },

  actions: {
    signIn: "Accedi",
    createWorkspace: "Crea uno spazio di lavoro",
    yourWorkspaces: "I tuoi spazi di lavoro",
    openWorkspace: (name: string) => `Apri ${name}`,
  },

  gatewayCard: {
    title: "Gateway non raggiungibile",
    before:
      "La dashboard non è riuscita a raggiungere il gateway tramite il service binding",
    after: ".",
    hint: "Se il problema persiste, controlla che il Worker del gateway sia distribuito e che il service binding punti a lui, poi ricarica la pagina.",
  },

  workspaceSwitch: (detail: string) =>
    `Impossibile cambiare spazio di lavoro (${detail}). Riprova.`,

  recheck: (detail: string) =>
    `Il controllo non è andato a buon fine (${detail}). Riprova tra un momento.`,
  recheckSubscription:
    "Per riattivare questo numero serve un abbonamento attivo, perché un altro numero usa già quello gratuito.",
};
