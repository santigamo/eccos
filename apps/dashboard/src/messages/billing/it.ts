import type { ReactNode } from "react";
import { plural } from "../../i18n/format";
import type { BillingCopy, Strong } from "./en";

const ORDINALS = ["primo", "secondo", "terzo", "quarto", "quinto", "sesto", "settimo", "ottavo", "nono", "decimo"];

export const it: BillingCopy = {
  page: { title: "Fatturazione", kicker: "Spazio di lavoro", notEnabled: "La fatturazione non è attiva su questa console." },

  panel: {
    title: "Fatturazione",
    description: "Eccos Cloud si paga per numero collegato, mai per messaggio.",
    status: "Stato",
    openBilling: "Apri la fatturazione",
    connectedNumbers: "Numeri collegati",
  },

  returned: {
    confirming: "Creem sta ancora confermando il pagamento. Ricarica questa pagina tra qualche secondo.",
    active: "Il tuo abbonamento è attivo. Ora puoi aggiungere numeri.",
  },

  status: {
    setup: "Ancora nessun abbonamento",
    active: "Attivo",
    past_due: "Pagamento non riuscito, nuovo tentativo in corso",
    cancelled: "Annullato, attivo fino a fine periodo",
    paused: "In pausa",
    closed: "Nessun abbonamento attivo",
    separate: "Fatturato a parte",
    notNeeded: "Nessun abbonamento necessario",
  },

  payment: {
    paid: "Pagato",
    pending: "In attesa",
    refunded: "Rimborsato",
    partialRefund: "Rimborso parziale",
    chargedBack: "Addebito contestato",
    cancelled: "Annullato",
    notPaid: "Non pagato",
  },

  creemNote: "Apre la pagina sicura di Creem, il nostro partner per i pagamenti.",
  cardNote: "Aggiungi la carta nella pagina sicura di Creem, il nostro partner per i pagamenti.",
  redirectFailed: "Non è stato possibile aprire la fatturazione. Riprova.",
  viewOnly: " · sola lettura",
  memberOnly: "Solo i proprietari e gli admin possono modificare la fatturazione. Chiedi a un proprietario o admin di questo spazio di lavoro.",

  stages: {
    unconnected: {
      label: "Non ancora configurato",
      title: "Collega il tuo primo numero",
      body: "Il tuo primo numero funziona senza abbonamento. Ti abboni dopo che è passato un messaggio.",
    },
    notActivated: {
      label: "Non ancora configurato",
      title: "Il tuo numero è collegato, ma non è ancora passato nessun messaggio",
      body: (deadline: string | null, strong: Strong): ReactNode[] => [
        "Termina la configurazione e invia o ricevi un messaggio tramite Eccos.",
        ...(deadline ? [" Se non succede entro il ", strong(deadline), ", il numero va in pausa finché non ti abboni."] : []),
        " Per terminare la configurazione non serve la carta.",
      ],
      notes: ["Abbonarti adesso è facoltativo.", "Puoi farlo anche dopo il primo messaggio."],
    },
    window: {
      label: "Finestra di configurazione",
      title: "Il tuo numero funziona. Abbonati per tenerlo attivo.",
      body: (activated: string, ends: string, strong: Strong): ReactNode[] => [
        `Il tuo primo messaggio è passato il ${activated}. La finestra di configurazione termina il `,
        strong(ends),
        " e non si può allungare. Dopo, gli invii si fermano e i messaggi non vengono inoltrati al tuo strumento finché non ti abboni. Non viene cancellato nulla.",
      ],
    },
    earlyAccess: {
      label: "Accesso anticipato",
      title: (days: number) =>
        `L'accesso anticipato termina tra ${plural("it", days, { one: `${days} giorno`, other: `${days} giorni` })}. Abbonati per continuare a inviare.`,
      body: (date: string, strong: Strong): ReactNode[] => [
        "Il ",
        strong(date),
        " gli invii si fermano e i messaggi non vengono inoltrati al tuo strumento finché non ti abboni. Non viene cancellato nulla.",
      ],
    },
    active: {
      label: "Attivo",
      titleManager: "Il tuo abbonamento è attivo. Tutto funziona.",
      titleMember: "L'abbonamento è attivo. Tutto funziona.",
      body: (numbers: number, price: string, next: string | null) =>
        `${plural("it", numbers, { one: `${numbers} numero`, other: `${numbers} numeri` })}, ${price} al mese + IVA.${next ? ` Prossimo addebito il ${next}.` : ""}`,
    },
    pastDue: {
      label: "Pagamento non riuscito",
      title: "L'ultimo pagamento non è andato a buon fine",
      body: (strong: Strong): ReactNode[] => [
        "Non siamo riusciti ad addebitare la tua carta. Riproveremo tra qualche giorno. ",
        strong("Nulla è in pausa: i tuoi numeri continuano a funzionare."),
        " Aggiorna la carta così il prossimo tentativo andrà a buon fine.",
      ],
      action: "Aggiorna la carta",
    },
    cancelled: {
      label: "Annullato",
      title: (ends: string | null) => (ends ? `Annullato. Tutto funziona fino al ${ends}.` : "Annullato. Tutto funziona fino a fine periodo."),
      body: (ends: string | null) =>
        `Fino ad allora non cambia nulla. ${ends ? `Il ${ends}` : "Alla scadenza"} i tuoi numeri vanno in pausa: gli invii si fermano e i messaggi non vengono inoltrati al tuo strumento. I nuovi messaggi vengono comunque salvati e non viene cancellato nulla.`,
      action: "Mantieni il mio abbonamento",
      note: "Hai cambiato idea? Puoi annullare la disdetta fino a poco prima di quella data.",
    },
    paused: { label: "In pausa", title: "Il tuo numero è in pausa. Non è stato cancellato nulla." },
    closed: { label: "Nessun abbonamento", title: "Non c'è nessun abbonamento attivo. Non è stato cancellato nulla." },
    pausedBody: {
      windowEnded: (date: string) => `La finestra di configurazione è terminata il ${date}.`,
      stopped: "Fermo per ora:",
      stoppedBody: " l'invio dei messaggi e il loro inoltro al tuo strumento.",
      working: "Continua a funzionare:",
      workingBody: " i nuovi messaggi vengono salvati, puoi leggere tutto qui e il tuo numero resta registrato presso Meta.",
      note: "Tutto riparte non appena ti abboni.",
    },
    separate: {
      label: "Fatturato a parte",
      title: "A questo spazio di lavoro non si addebita nulla qui",
      body: "Lo paga l'organizzazione che ha creato questo spazio di lavoro. Puoi collegare numeri e usare tutto. In questa pagina non c'è nulla da pagare né da configurare.",
      question: "Domande sulla fattura? Chiedi a chi ti ha invitato.",
    },
  },

  actions: {
    finishSetup: "Termina la configurazione",
    startSubscription: "Inizia l'abbonamento",
    startPrice: (price: string) => `Inizia l'abbonamento · ${price}/mese`,
    addNumber: "Aggiungi un numero",
  },

  timeLeft: (time: string) => `${time} rimasti`,
  daysLeft: (days: number) => `${plural("it", days, { one: `${days} giorno rimasto`, other: `${days} giorni rimasti` })}`,
  units: { day: "g", hour: "h", minute: "min" },
  at: "alle",

  plan: {
    title: "Piano",
    descriptionSeparate: "I numeri collegati a questo spazio di lavoro.",
    description: "Paghi per ogni numero collegato. Eccos non addebita mai per messaggio.",
    number: "Numero",
    countedAs: "Conta come",
    perMonth: "Al mese",
    firstNumber: "Primo numero",
    extraNumber: "Numero aggiuntivo",
    billedSeparately: "Fatturato a parte",
    included: "Incluso",
    totalPerMonth: "Totale al mese",
    vat: "+ IVA",
    separateNote: "Aggiungere un numero non crea alcun addebito in questa pagina.",
    secondNeedsSubscription: "Un secondo numero richiede prima l'abbonamento.",
    firstCosts: (price: string) => `Il tuo primo numero costa ${price} al mese.`,
    keeps: (numbers: number, next: string) =>
      `Aggiungere ${ORDINALS[numbers] ? `un ${ORDINALS[numbers]} numero` : "un altro numero"} mantiene il prezzo a ${next} al mese.`,
    adds: (numbers: number, added: string, next: string) =>
      `Aggiungere ${ORDINALS[numbers] ? `un ${ORDINALS[numbers]} numero` : "un altro numero"} costerebbe ${added} in più, quindi ${next} al mese.`,
    tierFive: (flat: string) => `Da sei numeri il prezzo smette di crescere: ${flat} al mese fino a quindici.`,
    tierFifteen: (flat: string, next: string) => `Fino a quindici numeri restano a ${flat} al mese; da sedici sono ${next} fino a cinquanta.`,
    tierFifty: (flat: string, each: string) => `Fino a cinquanta numeri restano a ${flat} al mese; oltre cinquanta ognuno aggiunge ${each}.`,
  },

  nextCharge: {
    title: "Prossimo addebito",
    cancelledDescription: "Hai annullato, quindi non ci saranno altri addebiti.",
    description: "Addebitato una volta al mese, lo stesso giorno.",
    retryingDescription: "Un pagamento non riuscito viene ritentato da solo. Nel frattempo nulla va in pausa.",
    date: "Data",
    amount: "Importo",
    none: "Nessuno",
    noneEnds: (date: string) => `Nessuno. L'abbonamento termina il ${date}`,
    nothingMore: "Non verrà addebitato altro",
    retryDate: "Riproviamo tra qualche giorno",
    onSecurePage: "Mostrato nella pagina sicura di Creem",
    plusVat: "più IVA",
  },

  card: {
    title: "Carta e fatture",
    nothingYet: "Ancora nulla da mostrare.",
    appearOnSubscribe: "Compaiono qui quando ti abboni.",
    appearBody: " Aggiungi la carta nella pagina sicura di Creem, il nostro partner per i pagamenti. Eccos non la vede né la conserva.",
    memberDescription: "Riservato a proprietari e admin.",
    memberStrong: "Non puoi vedere la carta, le fatture né l'opzione per annullare.",
    memberBody: " Se ti serve una fattura o vuoi cambiare qualcosa, chiedi a un proprietario o admin.",
  },

  paymentMethod: {
    title: "Metodo di pagamento",
    description: "Eccos non vede né conserva il numero della tua carta.",
    card: "Carta",
    keptByCreem: "La tua carta è conservata da Creem",
    update: "Aggiorna la carta",
  },

  invoices: {
    title: "Fatture",
    description: "Una fattura per ogni pagamento, per il tuo commercialista.",
    none: "Ancora nessun pagamento.",
    date: "Data",
    status: "Stato",
    amount: "Importo",
    pdf: "I PDF sono nella pagina sicura di Creem, il nostro partner per i pagamenti. Lì puoi aggiungere il nome della tua azienda e la partita IVA.",
    download: "Scarica le fatture",
  },

  change: {
    description: "I proprietari e gli admin possono modificare la fatturazione. Gli altri membri possono solo guardare.",
    priceTitle: "Variazioni di prezzo",
    title: "Modifica o annulla",
    follows: "Il prezzo segue da solo i tuoi numeri.",
    followsBody: " Collega un numero e sale. Rimuovine uno e scende dal prossimo addebito. Non c'è nessun piano da scegliere.",
    untilDate: (date: string) => `fino al ${date}`,
    untilEnd: "fino a fine periodo",
    ifYouCancel: "Se annulli",
    ifYouCancelBody: (until: string) =>
      `, tutto continua a funzionare ${until}. Dopo i tuoi numeri vanno in pausa. Non viene cancellato nulla e puoi tornare quando vuoi.`,
    cancel: "Annulla l'abbonamento",
  },

  afterPayment: {
    title: "Dopo l'abbonamento",
    description: "I messaggi conservati aspettano la tua decisione.",
    strong: "Tutto riparte subito.",
    before: " I messaggi conservati nel frattempo aspettano allora in ",
    link: "Numeri",
    after: ", e decidi tu se inoltrarli. Se il tuo strumento risponde da solo ai clienti, potrebbero ricevere risposte in ritardo, quindi non viene inviato nulla finché non fai clic.",
  },
};
