import { plural } from "../../i18n/format";
import type { SetupCopy } from "./en";

export const it: SetupCopy = {
  page: { title: "Configura WhatsApp", kicker: "Primi passi" },
  done: "Fatto",
  continueToConsole: "Continua alla console",
  copyLabels: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },

  sample: { message: "Ciao, questo è un test", reply: "Ciao! Abbiamo ricevuto il tuo messaggio." },

  window: {
    locale: "it",
    units: { day: "g", hour: "h", minute: "min" },
    left: (count: string) => `mancano ${count}`,
    days: (n: number) => plural("it", n, { one: `${n} giorno`, other: `${n} giorni` }),
    earlyAccess: (days: string) => `L'accesso anticipato termina tra ${days}. Abbonati per continuare a inviare.`,
    at: (date: string, time: string) => `${date} alle ${time}`,
    stripEarly: "Accesso anticipato",
    stripWindow: "Periodo di configurazione",
    subscribeNow: "Abbonati ora per evitare una pausa.",
    pausesOn: (when: string) => `Invio e inoltro si mettono in pausa il ${when}.`,
    pausesUnless: (when: string) => `Invio e inoltro si mettono in pausa il ${when} se non ti abboni.`,
    startSubscription: "Avvia abbonamento",
  },

  paused: {
    title: "Abbonati per riprendere, poi prova",
    body: "Invio e inoltro sono in pausa, quindi un test dal vivo non può ancora riuscire. Quando l'abbonamento sarà attivo, torna qui e prova la tua configurazione.",
  },

  goal: {
    connected: "Collegato",
    title: "Il tuo numero è collegato. Cosa vuoi fare per prima cosa?",
    intro: "Scegline una per iniziare. Le altre le potrai aggiungere dopo.",
    notSure: "Non sei sicuro? Inizia dalla prima. Ci vuole un minuto.",
    choices: {
      inbox: { title: "Rispondere solo da Eccos", detail: "Leggi e rispondi alle tue chat WhatsApp da qui, da qualsiasi computer. Non c'è altro da configurare." },
      tool: { title: "Collegarlo al mio strumento", detail: "Ogni nuovo messaggio arriva a Make, n8n, Zapier o al tuo sistema nel momento in cui arriva." },
      software: { title: "Inviare dal mio software", detail: "Il tuo programma invia messaggi WhatsApp tramite Eccos. Meglio con uno sviluppatore a portata di mano." },
    },
  },

  pick: {
    title: "Quale strumento deve ricevere i tuoi messaggi?",
    intro: "Ti mostreremo i clic esatti per quello.",
    later: "Potrai cambiare strumento in seguito, in Webhooks.",
    otherTitle: "Il mio sistema o un altro strumento",
  },

  guides: {
    make: {
      name: "Make",
      nameCap: "Make",
      detail: "Costruisci scenari unendo blocchi, senza codice.",
      owner: "scenario",
      steps: [
        { text: "In Make, crea un nuovo scenario." },
        { text: "Aggiungi il modulo chiamato **Webhooks**, poi scegli **Custom webhook**." },
        {
          text: "Clicca **Add**, dagli un nome qualsiasi, poi clicca **Copy address to clipboard**.",
          note: "Make mostra un link che inizia con `https://hook`. Quel link è l'indirizzo.",
        },
      ],
      listen: "Tieni Make aperto e clicca **Run once** perché resti in ascolto.",
      fix: "In Make, controlla che lo scenario sia attivo, oppure clicca **Run once**.",
    },
    n8n: {
      name: "n8n",
      nameCap: "n8n",
      detail: "Costruisci workflow, nel cloud o sul tuo server.",
      owner: "workflow",
      steps: [
        { text: "In n8n, crea un nuovo workflow." },
        { text: "Aggiungi il trigger **Webhook** e imposta il suo metodo HTTP su **POST**." },
        { text: "Copia il suo **Production URL**.", note: "Poi attiva il workflow, così l'indirizzo risponde." },
      ],
      listen: "Tieni il workflow attivo perché resti in ascolto.",
      fix: "In n8n, controlla che il workflow sia attivo e di aver copiato il **Production URL**.",
    },
    zapier: {
      name: "Zapier",
      nameCap: "Zapier",
      detail: "Costruisci Zap che collegano le tue app.",
      owner: "Zap",
      steps: [
        { text: "In Zapier, crea un nuovo Zap." },
        { text: "Come trigger, scegli **Webhooks by Zapier**, poi **Catch Hook**." },
        { text: "Clicca **Continue** e copia l'URL del webhook.", note: "Inizia con `https://hooks.zapier.com`." },
      ],
      listen: "Tieni Zapier aperto su **Test trigger**.",
      fix: "In Zapier, controlla che lo Zap sia pubblicato, oppure riapri il test del suo trigger.",
    },
    other: {
      name: "il tuo sistema",
      nameCap: "Il tuo sistema",
      detail: "Qualsiasi cosa che possa ricevere dati a un indirizzo web. Il tuo sviluppatore lo saprà.",
      owner: "sistema",
      steps: [
        { text: "Chiedi al tuo sviluppatore l'indirizzo web a cui il tuo sistema riceve i dati." },
        { text: "Deve accettare un POST con JSON e rispondere con uno stato 2xx." },
      ],
      listen: "Il tuo sistema deve essere in funzione e raggiungibile da internet.",
      fix: "Controlla che il tuo sistema sia in funzione e risponda a un POST a quell'indirizzo.",
    },
  },

  address: {
    title: (name: string | null) => (name ? `Ottieni l'indirizzo del tuo webhook da ${name}` : "Ottieni l'indirizzo del tuo webhook"),
    whatIs: "Cos'è l'indirizzo di un webhook?",
    whatIsBody: (owner: string) =>
      `Un link web che appartiene al tuo ${owner}. Eccos invia a quel link ogni nuovo messaggio WhatsApp, nel momento in cui arriva.`,
    paste: "Incolla qui l'indirizzo.",
    hint: "Il link pubblico completo, che inizia con https://",
    failed: "Non siamo riusciti a salvare quell'indirizzo. Controlla che sia il link completo e riprova.",
    save: "Salva e prova",
  },

  key: {
    title: "Crea la tua chiave API",
    whatIs: "Cos'è una chiave API?",
    whatIsBody:
      "Una password per il tuo software. Con essa, il tuo programma può inviare messaggi WhatsApp tramite Eccos. Tienila segreta, come il PIN della banca.",
    nameLabel: "Dalle un nome, per riconoscerla più tardi",
    namePlaceholder: "Sistema di prenotazioni",
    nameHint: "Per esempio, il nome del programma che la userà.",
    failed: "Non siamo riusciti a creare la chiave. Riprova tra un momento.",
    create: "Crea chiave",
  },

  send: {
    title: "Invia un test al tuo telefono",
    intro: "Tre passaggi. Quando il messaggio arriva al tuo telefono, la configurazione è completa.",
    copyKey: "Copia subito la tua chiave.",
    onlyOnce: "La mostriamo una sola volta.",
    phone: "Scrivi il tuo numero di telefono, con il prefisso internazionale.",
    example: "Incolla questo esempio in un terminale, oppure passalo al tuo sviluppatore.",
    copyExample: "Copia l'esempio",
    sampleNote: "Invia il messaggio di esempio di Meta, Hello World.",
    notDelivered: (reason: string | null) => `Meta non ha consegnato il messaggio${reason ? `: ${reason}` : ""}. Controlla il numero e invia di nuovo.`,
    waiting: "In attesa che il messaggio arrivi al tuo telefono",
    failed: "Non siamo riusciti a inviare il test. Riprova tra un momento.",
    sendHere: "Niente terminale? Invialo da qui",
  },

  inbox: {
    title: "Invia un WhatsApp al tuo numero",
    intro: "Inquadra il codice con un altro telefono, il tuo o quello di un collega. Il tuo messaggio comparirà qui in pochi secondi.",
    chatTitle: "Il tuo messaggio",
    chatPlaceholder: "Il tuo messaggio comparirà qui",
    waitingBold: "In attesa del tuo messaggio.",
    waitingRest: "Questa pagina si aggiorna da sola.",
    skip: "Salta il test e apri la posta in arrivo",
    arrivedTitle: "È arrivato. Ora rispondi.",
    arrivedIntro: "Quando la tua risposta arriva al telefono, la configurazione è completa.",
    stepArrived: "Messaggio arrivato",
    stepAnswer: "Rispondi",
    stepAnswerNote: "La risposta è pronta a destra. Inviala così com'è, oppure scrivi la tua.",
    stepReached: "La tua risposta arriva al telefono",
    notDelivered: (reason: string | null) => `Meta non ha consegnato la risposta${reason ? `: ${reason}` : ""}. Riprova dalla posta in arrivo.`,
    waitingConfirm: "In attesa che il telefono confermi di aver ricevuto la tua risposta.",
    fromInbox: "Rispondi invece dalla posta in arrivo",
    replyLabel: "La tua risposta",
    sendReply: "Invia risposta",
    replyHint: "Puoi cambiare il testo. È un messaggio vero.",
    replyFailed: "Non siamo riusciti a inviare la risposta. Riprova tra un momento.",
  },

  test: {
    notReceived: "Non ancora ricevuto",
    unreachableTitle: "Non siamo riusciti a raggiungere quell'indirizzo",
    unreachableBody: (owner: string) => `Controlla che sia corretto e che il tuo ${owner} sia attivo. Il tuo messaggio è al sicuro in Eccos.`,
    refusedTitle: (name: string) => `Il tuo messaggio è arrivato, ma ${name} non lo ha accettato`,
    refusedBody: (nameCap: string, status: number | null, owner: string) =>
      `${nameCap} ha risposto con un errore (${status}). Di solito l'indirizzo è stato copiato incompleto, oppure il ${owner} è disattivato. Il tuo messaggio è al sicuro in Eccos.`,
    noAnswer: "Nessuna risposta dall'indirizzo",
    answered: (nameCap: string, status: number | null) => `${nameCap} ha risposto ${status}`,
    whatToDo: "Cosa fare",
    copyAgain: (name: string | null) => (name ? `Copia di nuovo l'indirizzo in ${name} e incollalo qui.` : "Controlla l'indirizzo con il tuo sviluppatore e incollalo qui."),
    copyAgainNote: "Controlla che non manchi nulla alla fine.",
    changeAddress: "Cambia l'indirizzo",
    tryAgain: "Riprova",
    nowTitle: "Ora invia un WhatsApp al tuo numero",
    nowIntro: (name: string) => `Inquadra il codice con un altro telefono e premi invia. Qui vedrai il momento in cui ${name} lo riceve.`,
    live: "In diretta",
    saved: "Indirizzo salvato",
    messageArrived: "Messaggio arrivato",
    waitingMessage: "In attesa di un messaggio sul tuo numero",
    confirms: (nameCap: string) => `${nameCap} conferma di averlo ricevuto`,
    completes: "Questo completa la tua configurazione.",
    arrivedLine: (name: string) => `Messaggio arrivato. In attesa che ${name} risponda.`,
    updates: "Questa pagina si aggiorna da sola.",
    fallbackChat: "Il tuo messaggio",
    fallbackText: "Messaggio",
  },

  selfTest: {
    qr: (phone: string) => `Codice QR che apre una chat WhatsApp con ${phone}`,
    point: "Inquadra questo codice con la fotocamera di qualsiasi telefono. WhatsApp si apre con il messaggio pronto. Premi invia.",
    orType: "Oppure scrivilo tu",
    otherPhone: "Usa un telefono diverso da quello che ha questo numero.",
  },

  chat: { label: "La chat, come la mostra WhatsApp" },

  proof: {
    delivered: (who: string, time: string) => `Consegnato a ${who} alle \`${time}\`.`,
    received: (who: string, time: string) => `Ricevuto da ${who} alle \`${time}\`.`,
    accepted: (nameCap: string, time: string) => `${nameCap} lo ha accettato alle \`${time}\`.`,
  },

  paywall: {
    title: "Funziona. Il tuo numero è attivo su Eccos.",
    itWorks: "Funziona",
    theProof: "La prova",
    keepRunning: "Tienilo attivo",
    price: (euros: number) => `${euros} € al mese`,
    priceFor: (numbers: number) => (numbers > 1 ? `per i tuoi ${numbers} numeri, + IVA` : "per questo numero, + IVA"),
    bullets: ["Eccos non fa mai pagare per messaggio.", "Ogni numero in più costa 3 € al mese.", "Disdici quando vuoi. Il tuo numero resta tuo."],
    start: (euros: number) => `Avvia abbonamento · ${euros} €/mese`,
    askAdmin: "Chiedi a un proprietario o admin di questo spazio di lavoro di avviare l'abbonamento.",
    notReady: (count: string) =>
      `Non sei ancora pronto? Il tuo periodo di configurazione termina tra ${count}. Dopo, l'invio si ferma e i messaggi non vengono inoltrati finché non ti abboni. Non viene cancellato nulla.`,
  },
};
