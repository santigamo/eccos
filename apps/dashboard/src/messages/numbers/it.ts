import type { ReactNode } from "react";
import { plural } from "../../i18n/format";
import type { NumbersCopy, UnconfirmedSyncs } from "./en";

const not = (hasNumber: boolean) => (hasNumber ? "Questo numero non è collegato" : "Questo account non è collegato");
const notYet = (hasNumber: boolean) => (hasNumber ? "Questo numero non è ancora collegato" : "Questo account non è ancora collegato");
const SYNC_NAMES: Record<UnconfirmedSyncs, string> = {
  contacts: "i contatti",
  history: "la cronologia delle chat",
  both: "i contatti e la cronologia delle chat",
};
const CONTACTS = "I contatti della tua app WhatsApp Business non sono stati importati";
const HISTORY = "La cronologia delle chat della tua app WhatsApp Business non è stata importata";
const CONTACTS_KEPT = " Sono ancora nell'app sul tuo telefono.";
const HISTORY_KEPT = " Le chat passate restano nell'app sul tuo telefono, e Conversazioni mostra i messaggi da ora in poi.";

export const it: NumbersCopy = {
  page: {
    title: "Numeri",
    kicker: "Collegamento",
    firstRunTitle: "Collega WhatsApp",
    firstRunKicker: "Primi passi",
    addNumber: "+ Aggiungi numero",
    addTitle: "Aggiungi un altro numero",
    addDescription: "Gli stessi passaggi del tuo primo numero. Meta si apre in una finestra sua.",
    askAnAdmin: "Chiedi a un proprietario o admin di questo spazio di lavoro di collegare un numero.",
    notConnected: (id: string) => `Il numero ${id} non è collegato qui, quindi non si può provare.`,
  },

  table: {
    number: "Numero",
    reference: "Riferimento",
    status: "Stato",
    capabilities: "Ricevi · Invia · Cronologia",
    nextStep: "Prossimo passo",
    testSending: "Prova invio",
    howToFix: "Come risolvere",
    actionsFor: (who: string) => `Azioni per ${who}`,
    recheck: "Ricontrolla",
    recheckWho: (who: string) => `Ricontrolla ${who}`,
    removeNumber: "Rimuovi numero",
    reconnect: "Ricollega",
    remove: "Rimuovi",
    removeWho: (label: string) => `Rimuovi ${label}`,
    since: (stamp: string) => `Dal ${stamp}.`,
    checkNow: "Controlla ora",
    checkWho: (wabaId: string) => `Controlla ora se ${wabaId} ha un numero di telefono`,
  },

  notes: {
    disconnected: "Scollegato da Meta",
    next: "Prossimo passo",
    nextBody: (count: number, links: { conversations: ReactNode | null; target: ReactNode; key: ReactNode }): ReactNode[] => [
      count === 1 ? "Questo numero è attivo." : "Questi numeri sono attivi.",
      ...(links.conversations ? [" Rispondi ai clienti da ", links.conversations, "."] : []),
      " Per ricevere gli eventi nel tuo sistema, ",
      links.target,
      "; per inviare dal tuo server, ",
      links.key,
      ".",
    ],
    conversations: "Conversazioni",
    setTarget: "imposta una destinazione di inoltro",
    createKey: "crea una chiave API",
    pending: "In attesa di Meta",
    pendingBody: (count: number) =>
      plural("it", count, {
        one: "Questo numero è registrato, ma Eccos non ha ancora finito di iscriverlo ai suoi webhook di Meta. Continua a riprovare da solo. Ricontrolla lo fa subito.",
        other: `${count} numeri sono registrati, ma Eccos non ha ancora finito di iscriverli ai loro webhook di Meta. Continua a riprovare da solo. Ricontrolla lo fa subito.`,
      }),
    awaitingPhone: "In attesa di un numero di telefono",
    awaitingPhoneBody: (count: number) =>
      `${plural("it", count, {
        one: "Un account WhatsApp Business è collegato ma non ha ancora un numero di telefono. Aggiungine uno in WhatsApp Manager e comparirà qui da solo, senza ricollegare nulla.",
        other: `${count} account WhatsApp Business sono collegati ma non hanno ancora un numero di telefono. Aggiungine uno a ciascuno in WhatsApp Manager e compariranno qui da soli, senza ricollegare nulla.`,
      })} Se ne hai appena aggiunto uno, controlla ora.`,
    failed: "Collegamento non riuscito",
    notCoexistence: "Nessuna cronologia dall'app WhatsApp Business",
    notCoexistenceBody: (count: number) =>
      plural("it", count, {
        one: "Questo numero è stato collegato come numero dell'app WhatsApp Business, ma Meta indica che non lo è. Invia e riceve normalmente; le sue chat e i suoi contatti dell'app WhatsApp Business non sono stati sincronizzati e non lo saranno.",
        other: `${count} numeri sono stati collegati come numeri dell'app WhatsApp Business, ma Meta indica che non lo sono. Inviano e ricevono normalmente; le loro chat e i loro contatti dell'app WhatsApp Business non sono stati sincronizzati e non lo saranno.`,
      }),
    unavailable: "Alcuni dati dell'app WhatsApp Business non sono stati importati",
  },

  provisioning: {
    supportPhrase: "contatta il supporto Eccos",
    refused: {
      contacts: {
        already_synced: `${CONTACTS}: Meta consente quell'importazione una sola volta per numero, ed è già stata usata. Per ripeterla, contatta il supporto Eccos.${CONTACTS_KEPT}`,
        history_sharing_off: `${CONTACTS}: la condivisione della cronologia era disattivata nell'app quando il numero è stato collegato.${CONTACTS_KEPT}`,
        not_permitted: `${CONTACTS}: Meta ha rifiutato l'importazione per questo numero.${CONTACTS_KEPT}`,
      },
      history: {
        already_synced: `${HISTORY}: Meta consente quell'importazione una sola volta per numero, ed è già stata usata. Per ripeterla, contatta il supporto Eccos.${HISTORY_KEPT}`,
        history_sharing_off: `${HISTORY}: la condivisione della cronologia era disattivata nell'app quando il numero è stato collegato.${HISTORY_KEPT}`,
        not_permitted: `${HISTORY}: Meta ha rifiutato l'importazione per questo numero.${HISTORY_KEPT}`,
      },
    },
    someNotImported: "Alcuni dati dell'app WhatsApp Business non sono stati importati. Contatta il supporto Eccos.",
    recheckFailed: "Non è stato possibile collegare questo numero. Vedi «Collegamento non riuscito» qui sopra.",
    recheckDisconnected: "Meta indica ancora questo numero come scollegato. Apri l'app WhatsApp Business o ricollega il numero.",
    recheckPending: "Meta non ha ancora confermato l'iscrizione. Eccos continuerà a riprovare.",
    expired: (hasNumber: boolean) =>
      `${not(hasNumber)}: la finestra di 24 ore per importare la cronologia delle chat dell'app WhatsApp Business è scaduta. L'app continua a funzionare sul tuo telefono. Contatta il supporto Eccos.`,
    unconfirmed: (hasNumber: boolean, syncs: UnconfirmedSyncs) =>
      `${notYet(hasNumber)}: Eccos ha chiesto a Meta di importare ${SYNC_NAMES[syncs]} della tua app WhatsApp Business e non ha potuto confermare che Meta abbia iniziato. Meta consente quell'importazione una sola volta, quindi Eccos non la richiederà di nuovo da solo. L'app continua a funzionare sul tuo telefono. Contatta il supporto Eccos per completare il collegamento, e non collegare di nuovo il numero, né qui né in un altro spazio di lavoro.`,
    importStarted: (hasNumber: boolean) =>
      `${not(hasNumber)}: Eccos ha iniziato a importare i dati della tua app WhatsApp Business e non è riuscito a finire. L'app continua a funzionare sul tuo telefono. Contatta il supporto Eccos.`,
    setupUnfinished: (hasNumber: boolean) =>
      `${notYet(hasNumber)}: Eccos non è riuscito a completare la configurazione. Collegalo di nuovo; se non funziona ancora, contatta il supporto Eccos.`,
    disconnectReasons: {
      account_deleted: "Meta indica che questo account WhatsApp Business è stato eliminato.",
      partner_removed: "Eccos è stato rimosso come partner di questo account WhatsApp Business in Meta.",
      app_uninstalled: "L'accesso dell'app Eccos a questo account WhatsApp Business è stato rimosso in Meta.",
      account_disabled: "Meta ha disattivato questo account WhatsApp Business.",
      not_found: "Meta non trova più questo account WhatsApp Business, o non lo mostra più a Eccos.",
      token_invalid: "Meta non accetta più l'accesso che questo account ha concesso a Eccos.",
      no_permission: "Eccos non ha più il permesso di usare questo account WhatsApp Business.",
      coexistence_lapsed: "Questo numero è uscito dalla WhatsApp Cloud API, probabilmente perché l'app WhatsApp Business non viene aperta da giorni. Apri l'app WhatsApp Business o ricollegalo.",
    },
    disconnectUnknown: "Meta non consente più a Eccos di usare questo account.",
    disconnectedWaysOut:
      "Eccos non può più inviare da questo account; i messaggi che Meta consegna ancora continuano ad arrivare. Ricontrolla se pensi che sia un errore, ricollegalo se l'account esiste ancora in Meta, o rimuovilo da questo spazio di lavoro.",
  },

  remove: {
    title: (label: string) => `Rimuovere ${label} da questo spazio di lavoro?`,
    wholeAccount: (count: number) => `Così rimuovi l'intero account WhatsApp Business, con i suoi ${count} numeri.`,
    consequences: (relay: boolean) => [
      "Eccos smette di ricevere e inviare messaggi per questo account, inclusi invii programmati e invii di massa.",
      relay
        ? "Ciò che Eccos conserva di questo account viene eliminato subito, senza aspettare 30 giorni, compresi gli eventi non ancora inoltrati. Non torna nemmeno se ricolleghi l'account."
        : "Conversazioni e file restano per 30 giorni, o meno se prima scade il periodo della tua cronologia, poi vengono eliminati. Tornano solo se questo spazio di lavoro ricollega lo stesso account entro quei 30 giorni.",
      "Il numero non viene eliminato in Meta: resta nel tuo account WhatsApp Business.",
      "Per usarlo di nuovo con Eccos, collegalo con Aggiungi numero.",
    ],
    provisioning: "Eccos sta configurando questo numero proprio ora. Riprova tra un minuto.",
    retry: "Non è stato possibile rimuovere il numero. Riprova.",
    cancel: "Annulla",
    removing: "Rimozione…",
    confirm: "Rimuovi numero",
  },

  link: {
    open: "Link per un'altra persona",
    title: "Link di collegamento per un'altra persona",
    description:
      "Invia questo link a chi ha il telefono. Collega il numero dal suo computer, senza un account Eccos. Vale 7 giorni, per un collegamento.",
    sentAlready: "Questo link è già stato inviato. Creane uno nuovo per vederne di nuovo l'indirizzo; quello vecchio smette di funzionare.",
    makeNew: "Crea un nuovo link per collegare un altro numero.",
    status: "Stato",
    loading: "Caricamento…",
    copy: "Copia link",
    copyLabels: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
    newLink: "Nuovo link",
    replaces: "Un nuovo link sostituisce questo, che smette di funzionare.",
    stepUp: {
      ownTitle: "Stai collegando il tuo numero?",
      ownBody: {
        "reauth-required":
          "Non ti serve un codice di verifica per questo. Collegalo qui, oppure copia l'indirizzo di questa pagina per aprirla su un altro dispositivo.",
      },
      connectHere: "Collega qui",
      copyPage: "Copia indirizzo della pagina",
      otherBody: {
        "reauth-required":
          "Un link di collegamento permette a chiunque lo abbia di aggiungere un numero a questo spazio di lavoro senza accedere, quindi per crearne uno serve di nuovo il tuo codice di verifica.",
      },
      proceed: {
        "reauth-required": "Conferma con codice",
      },
    },
    states: {
      pending: "Non ancora aperto",
      opened: "Aperto, non completato",
      connected: (phone: string | null) => (phone ? `Collegato ${phone}` : "Collegato"),
      unconfirmed: "Usato, ma il risultato non è stato confermato. Controlla Numeri.",
      expired: "Scaduto",
    },
  },

  held: {
    title: "Mentre eri in pausa",
    stored: (count: number) =>
      plural("it", count, {
        one: `${count} evento conservato che il tuo strumento non ha ancora visto`,
        other: `${count} eventi conservati che il tuo strumento non ha ancora visto`,
      }),
    lateReplies: "Se il tuo strumento risponde ai clienti da solo, potrebbero ricevere risposte in ritardo.",
    replay: (count: number) =>
      plural("it", count, { one: `Reinvia ${count} evento conservato`, other: `Reinvia ${count} eventi conservati` }),
    askAnAdmin: "Chiedi a un proprietario o admin di questo spazio di lavoro di reinviarli.",
    stillPaused: "Lo spazio di lavoro è ancora in pausa, quindi non è stato inviato nulla.",
    failed: "Il reinvio non è andato a buon fine. Riprova.",
  },
};
