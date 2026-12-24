import { formatNumber, plural } from "../../i18n/format";
import type { ScheduledCopy } from "./en";

const n = (value: number) => formatNumber("it", value);

export const it: ScheduledCopy = {
  locale: "it",
  title: "Invii programmati",
  kicker: "Invii",
  guide: "Guida agli invii programmati",

  states: {
    pending: "in attesa",
    sending: "in invio",
    sent: "inviato",
    failed: "fallito",
    unknown: "sconosciuto",
    cancelled: "annullato",
    held: "trattenuto",
  },
  tabsAria: "invii programmati per stato",
  intro:
    "Un modello a una persona a un'ora precisa, con una chiave del tuo sistema. Un invio in attesa parte all'ora stabilita, oppure scade.",
  pausedNote: (pending: number) =>
    `Gli invii sono in pausa per questo spazio di lavoro. ${plural("it", pending, { one: "L'invio in attesa aspetta", other: `I ${n(pending)} invii in attesa aspettano` })}, e quelli che non sono partiti entro la scadenza non vengono inviati.`,
  schedule: "Programma un invio",
  scheduledFor: (when: string) => `Programmato per ${when}`,
  soonest: "Più vicini",
  showPending: "Mostra in attesa",

  columns: {
    sendAt: "Invio",
    key: "Chiave",
    to: "A",
    template: "Modello",
    attempts: "Tentativi",
    outcome: "Esito",
    phone: "Telefono",
    actions: "Azioni",
  },
  cancel: "Annulla",
  keyTitle: (created: string, updated: string) => `creato ${created} · aggiornato ${updated}`,
  expired: "scaduto",
  unknownOutcome: "esito sconosciuto",
  expires: (clock: string) => `scade alle ${clock}`,
  expiresOn: (day: string, clock: string) => `scade ${day}, ${clock}`,

  empty: {
    pending: { label: "NIENTE IN ATTESA", description: "Nessun invio aspetta di partire. Quelli conclusi sono nelle altre schede." },
    sending: { label: "NIENTE IN INVIO", description: "Nessun invio sta partendo in questo momento." },
    sent: { label: "ANCORA NESSUN INVIO", description: "Qui compaiono gli invii partiti." },
    failed: { label: "NESSUN INVIO FALLITO", description: "Nessun invio programmato è stato rifiutato da Meta o è scaduto." },
    unknown: { label: "NESSUN ESITO SCONOSCIUTO", description: "Ogni invio tentato ha ricevuto una risposta da Meta." },
    cancelled: { label: "NESSUNO ANNULLATO", description: "Nessun invio programmato è stato annullato." },
    noMatches: { label: "NESSUNA CORRISPONDENZA", description: "Non restano invii programmati in questa pagina.", back: "← torna alla prima pagina" },
  },

  firstRun: {
    label: "Ancora nessun invio programmato",
    title: "Invia un modello all'ora che scegli",
    lede: "Un modello approvato a una persona a un'ora precisa: un promemoria di appuntamento, un avviso di rinnovo, un follow-up. Il tuo sistema di prenotazioni lo programma, lo sposta e lo annulla; Eccos lo invia in orario.",
    hint: "Non hai un sistema di prenotazioni? Programmane uno a mano: un modello, una persona, un orario.",
    doorSentence: "Una richiesta per promemoria, con il tuo id.",
    schedule: "programma",
    move: "sposta",
    cancel: "annulla",
    fullRequest: "La richiesta completa · programma un invio",
    footnote: "Ogni invio si programma uno alla volta, fino a 90 giorni prima. Niente si ripete da solo.",
  },

  example: {
    bookedTitle: "Viene fissato un appuntamento",
    bookedNote: "Il tuo sistema programma il promemoria con l'id dell'appuntamento.",
    bookedDay: "ven 20 nov, 09:00",
    movedTitle: "L'appuntamento si sposta",
    movedNote: "Stesso id, nuovo orario. Se lo annulli, non viene inviato nulla.",
    movedDay: "sab 21 nov, 11:30",
    was: "prima",
    sentTitle: "Ana lo riceve in orario",
    sentNote: "In orario o mai: un invio che non può partire entro l'ora successiva non viene inviato.",
    business: "La tua attività",
    body: "Ciao {{1}}, ti ricordiamo il tuo appuntamento di oggi alle {{2}}.",
    values: { 1: "Ana", 2: "13:30" },
  },

  cancelDialog: {
    title: "Annullare questo invio programmato?",
    keep: "Tienilo",
    confirm: "Annulla invio",
    busy: "Annullamento…",
    copy: (to: string, day: string, clock: string, zone: string) =>
      `Non verrà inviato a ${to} il ${day} alle ${clock} ${zone}. Si può riprogrammare con la stessa chiave.`,
    tooLate: "Troppo tardi per annullare",
    alreadyEnded: (phrase: string) => `È già concluso: ${phrase}.`,
    ended: {
      sending: "è in corso di invio",
      sent: "è stato inviato",
      expired: "è scaduto",
      failed: "è fallito",
      unknown: "ha un esito sconosciuto",
      pending: "in attesa",
      cancelled: "annullato",
    },
  },

  sheet: {
    title: "Programma un invio",
    description: "Un modello approvato, a una persona, all'ora che scegli.",
    emptyTemplates: "Si può programmare solo un modello approvato. I modelli approvati compaiono qui.",
    changeTemplate: "Cambia modello",
    submit: "Programma",
    submitFor: (when: string) => `Programma per ${when}`,
    notScheduled: "Non programmato",
    fileTooEarly: (days: number) =>
      `Meta conserva per ${days} giorni i file caricati e questo invio potrebbe partire più tardi. Scegli una data precedente, oppure rimuovi il file e incolla un link pubblico.`,
    couldNotComplete: "La console non è riuscita a completare la richiesta. Controlla la lista prima di riprovare.",
  },

  when: {
    heading: "Quando",
    day: "Giorno",
    time: "Ora",
    ifDelayed: "In caso di ritardo",
    notSentAfter: (label: string) => `Non inviare dopo ${label}`,
    delays: ["15 minuti", "1 ora", "3 ore", "1 giorno", "7 giorni"],
    change: "Cambia",
    delayNote: "Se Eccos non riesce a inviarlo entro quel momento, non viene inviato.",
    key: "Chiave",
    keyTitle: "Da 1 a 128 lettere, cifre e . _ : -",
    keyNote:
      "Identifica questo invio nella lista. Non usare un nome o un numero di telefono: la chiave compare negli indirizzi e nelle righe di audit.",
    zoneName: (city: string) => `Ora di ${city}`,
    dstSkipped: (time: string, date: string, zone: string, resolved: string) =>
      `Le ${time} non esistono il ${date} in ${zone}; verrà inviato alle ${resolved}.`,
    dstTwice: (time: string, date: string, zone: string, zoneName: string) =>
      `Le ${time} ricorrono due volte il ${date} in ${zone}; verrà inviato la prima volta, alle ${time} ${zoneName}.`,
  },

  problems: {
    pickWhen: "Scegli un giorno e un'ora.",
    past: "Scegli un'ora nel futuro. Per inviarlo subito, usa Invia prova sul modello.",
    tooFar: (until: string) => `Un invio si può programmare fino a 90 giorni prima (fino al ${until}).`,
    countryCode: "Includi il prefisso internazionale, che inizia con +.",
  },

  failure: {
    keyExists: (existing: { status: string; when: string } | null) =>
      `Esiste già un invio con questa chiave${existing ? ` (${existing.status} per ${existing.when})` : ""}. Scegli un'altra chiave.`,
    invalidTime: "Quell'ora non si può programmare.",
    invalidRequest: "Eccos ha rifiutato questa richiesta.",
    accountSuspended: "Eccos ha sospeso questo spazio di lavoro, quindi non si può programmare nulla.",
    wabaSuspended: "Eccos ha sospeso questo account WhatsApp Business, quindi non si può programmare nulla da qui.",
    bulkPaused: (reason: string | null) =>
      reason === "meta_368"
        ? "Meta ha bloccato temporaneamente questo account per una violazione delle sue regole, quindi gli invii programmati sono in pausa finché il supporto di Eccos non la toglie. Non è stato programmato nulla."
        : "Meta valuta di bassa qualità uno dei numeri di questo account, quindi gli invii programmati sono in pausa finché non migliora. Non è stato programmato nulla.",
    relayOnly: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi non si può programmare nulla.",
    subscriptionRequired: "Gli invii sono in pausa per questo spazio di lavoro, quindi non si può programmare nulla.",
    noPhone: "Questo numero non è più collegato all'account.",
    tooManyPending: "Questo account ha già 50.000 invii in attesa, che è il limite.",
    templateNotApproved: (template: string, status: string | null) =>
      `${template} non è più approvato: Meta ora lo indica come ${status ?? "non approvato"}. Non è stato programmato nulla.`,
    templateNotFound: (template: string) => `Meta non elenca più ${template}. Non è stato programmato nulla.`,
    templatesUnreachable: "Eccos non è riuscito a controllare il modello con Meta. Non è stato programmato nulla. Riprova.",
  },
};
