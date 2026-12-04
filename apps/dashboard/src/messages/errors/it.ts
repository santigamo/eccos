import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

const CREDIT_LINE = {
  title: "Meta ha rifiutato gli invii di questo numero",
  detail:
    "Di solito è la linea di credito di un fornitore precedente ancora collegata in Meta. Vedi Come risolvere in Numeri.",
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
      "totp-required": {
        title: "Configura la verifica in due passaggi",
        detail:
          "Questa azione è protetta. Configura la verifica in due passaggi nelle Impostazioni, poi riprova.",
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
      title: "Gli invii sono in pausa",
      detail:
        "Questo spazio di lavoro non ha un abbonamento attivo, quindi non è stato inviato nulla. Riattivalo in Impostazioni, sotto Fatturazione.",
    },
    rate_limited: {
      title: "Limite di invio raggiunto",
      detail:
        "Questo spazio di lavoro ha raggiunto il limite di invio. È condiviso con l'API, quindi aspetta un momento e riprova.",
    },
    no_phone: {
      title: "Numero non più disponibile",
      detail:
        "Quel numero non è più registrato su questo account WhatsApp Business. Ricarica la pagina e scegline un altro.",
    },
    recipient_not_allowlisted: {
      title: "Destinatario non consentito",
      detail:
        "Questo destinatario non è nell'elenco consentito del numero di prova. Aggiungilo in WhatsApp > Configurazione API nell'App Dashboard di Meta e riprova.",
    },
    template_not_found: {
      title: "Modello non disponibile",
      detail:
        "Meta non ha una traduzione approvata di questo modello nella lingua scelta. Controlla il suo stato in WhatsApp Manager.",
    },
    in_progress: {
      title: "Invio non confermato",
      detail:
        "Un tentativo precedente di questo invio non è stato confermato e potrebbe essere già partito. Controlla la conversazione prima di inviare di nuovo.",
    },
    unknown: {
      title: "Invio non confermato",
      detail:
        "Meta non ha confermato questo invio, quindi potrebbe essere già partito. Controlla la conversazione prima di inviare di nuovo.",
    },
    key_reused: {
      title: "Invio non ripetuto",
      detail:
        "Questo invio è già stato usato per un altro messaggio. Ricarica la pagina e riprova.",
    },
    parameter_mismatch: {
      title: "I parametri non corrispondono",
      detail:
        "Meta si aspettava altri parametri per questo modello. Il contenuto approvato potrebbe essere cambiato dal caricamento della pagina.",
    },
    window_closed: {
      title: "Fuori dalla finestra di 24 ore",
      detail:
        "WhatsApp consente testo libero solo entro 24 ore dall'ultimo messaggio del cliente. Invia invece un modello approvato.",
    },
    graph: {
      title: "Meta ha rifiutato l'invio",
      detail: "Meta ha rifiutato il messaggio senza dire perché.",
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
      "131047": {
        title: "Fuori dalla finestra di 24 ore",
        detail:
          "Il cliente non ha scritto nelle ultime 24 ore, quindi WhatsApp accetta solo un modello approvato. Invia un modello per riprendere la conversazione.",
      },
      "131026": {
        title: "Il destinatario non può ricevere messaggi",
        detail:
          "Il numero non è su WhatsApp, usa un'app non aggiornata o non ha accettato gli ultimi termini di WhatsApp. Chiedi al cliente di aggiornare WhatsApp e di scrivere prima a questo numero.",
      },
      "131049": {
        title: "Trattenuto da Meta",
        detail:
          "Meta non ha consegnato questo messaggio per tutelare l'interesse del cliente, di solito perché ha ricevuto molti messaggi di marketing. Non è un errore di Eccos: riprova più tardi invece di rinviarlo subito.",
      },
      "131050": {
        title: "Il cliente non vuole più messaggi di marketing",
        detail:
          "Il cliente ha scelto di non ricevere più messaggi di marketing da questa azienda. Non riprovare.",
      },
      "131051": {
        title: "Tipo di messaggio non supportato",
        detail:
          "WhatsApp non supporta questo tipo di messaggio. Invialo con un tipo supportato.",
      },
      "131053": {
        title: "Caricamento del file non riuscito",
        detail:
          "Meta non è riuscita a caricare il file di questo messaggio. Controlla che tipo e dimensione siano supportati, poi invia di nuovo.",
      },
      "131056": {
        title: "Troppi messaggi a questo cliente",
        detail:
          "Questo numero ha inviato troppi messaggi allo stesso cliente in poco tempo. Aspetta prima di scrivergli di nuovo; gli altri clienti non sono interessati.",
      },
      "130429": {
        title: "Limite di velocità raggiunto",
        detail:
          "Questo numero ha raggiunto il limite di messaggi al secondo di Meta. Aspetta un attimo e invia di nuovo, oppure invia più lentamente.",
      },
      "10": CREDIT_LINE,
      "2593184": CREDIT_LINE,
      "131005": {
        title: "Meta ha negato l'accesso",
        detail:
          "Meta non consente a Eccos di inviare da questo numero: è un problema di permessi lato Meta, spesso con il nuovo modello di account dei numeri che usano anche l'app WhatsApp Business. L'app continua a funzionare sul tuo telefono e i messaggi in entrata arrivano comunque. Contatta il supporto Eccos e non collegare di nuovo il numero: non lo risolve.",
      },
      "131042": {
        title: "Problema di pagamento",
        detail:
          "Meta ha trovato un problema con il metodo di pagamento di questo account WhatsApp Business. Controlla la fatturazione in WhatsApp Manager.",
      },
      "131031": {
        title: "Account bloccato",
        detail:
          "Meta ha bloccato questo account WhatsApp Business, di solito per una violazione delle norme. Controlla il suo stato in WhatsApp Manager.",
      },
      "368": {
        title: "Bloccato per violazione delle norme",
        detail:
          "Meta ha limitato questo account WhatsApp Business per aver violato una norma della piattaforma. Controlla la violazione in WhatsApp Manager.",
      },
      "132000": {
        title: "I parametri non corrispondono",
        detail:
          "L'invio non ha compilato le variabili del modello come approvato. Controlla il modello e invia tutti i valori che si aspetta.",
      },
      "132001": {
        title: "Modello non disponibile",
        detail:
          "Il modello non esiste in questa lingua o non è ancora approvato. Controlla nome, lingua e stato in Modelli.",
      },
      "132015": {
        title: "Modello in pausa",
        detail:
          "Meta ha messo in pausa questo modello per bassa qualità. Modificalo e invia di nuovo quando Meta lo approva.",
      },
      "132016": {
        title: "Modello disattivato",
        detail:
          "Meta ha disattivato questo modello in modo definitivo dopo ripetute pause per bassa qualità. Crea un nuovo modello con contenuto diverso.",
      },
    },
    unknown: {
      title: "Errore di Meta",
      noDescription:
        "La console non ha ancora una descrizione per questo codice.",
      noReason: "Meta non ha detto perché.",
    },
  },

  /** What a failure screen offers to do next. */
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
};
