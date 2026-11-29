import type { SignupErrorCode, SignupErrorCopy } from "../connect-result";
import type { ConnectCopy } from "./en";

type Pair = [done: string, todo: string];

const BUSINESS_SETTINGS = "https://business.facebook.com/settings";
const META_AI_FAQ = "https://faq.whatsapp.com/1326310392254030";

const PAGE_LINKED: SignupErrorCopy = {
  title: "Una Pagina Facebook è collegata a questo numero",
  body: "In Meta Business Suite, rimuovi la Pagina da Impostazioni, Account, Pagine, oppure usa un altro numero.",
};

const signupErrors: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": {
    title: "Un altro portfolio aziendale ha questo numero",
    body: "Di solito è il tuo vecchio fornitore WhatsApp. Chiedigli di liberare il numero, poi ricomincia.",
  },
  "3441069": {
    title: "Questo numero è sull'app WhatsApp normale",
    body: "Spostalo sull'app WhatsApp Business e scegli l'opzione dell'app Business, oppure usa un altro numero.",
  },
  "3441070": {
    title: "Questo numero è già in uso su WhatsApp",
    body: "Se è sull'app Business, ricomincia con l'opzione dell'app Business. Altrimenti usa un altro numero, o prima elimina il suo account WhatsApp.",
  },
  "3441072": {
    title: "Questo numero è sull'app WhatsApp Business",
    body: "Ricomincia e scegli l'opzione dell'app Business, oppure usa un numero che non è sull'app.",
  },
  "3441090": {
    title: "Un altro account del tuo portfolio ha questo numero",
    body: "Rimuovilo da quell'account WhatsApp Business in WhatsApp Manager, poi ricomincia.",
  },
  "3441071": {
    title: "Il tuo account Facebook richiede l'autenticazione a due fattori",
    body: "Il portfolio che possiede questo numero la richiede. Attivala nelle impostazioni di sicurezza di Facebook, poi ricomincia.",
  },
  "3441075": {
    title: "La verifica in due passaggi è attiva su questo numero",
    body: "È il PIN WhatsApp del numero, non il tuo accesso a Facebook. Disattivala, poi ricomincia.",
  },
  "2655145": {
    title: "Meta ha limitato il tuo account Facebook",
    body: "Controlla la limitazione nell'assistenza per le aziende di Meta (Business Support Home), oppure chiedi a un'altra persona della tua azienda di collegare il numero.",
  },
  "2655123": PAGE_LINKED,
  "2655082": PAGE_LINKED,
  "3441093": {
    title: "Questo numero si sta ancora scollegando",
    body: "Può richiedere da pochi minuti a più di un giorno. Riprova più tardi, oppure usa un altro numero.",
  },
  "2494064": {
    title: "Questo numero è registrato altrove su WhatsApp",
    body: "Potrebbe essere sull'app WhatsApp o con un altro fornitore API. Rimuovilo da lì, oppure usa un altro numero.",
  },
};

/** The connect flow, in Italian (informal). */
export const it: ConnectCopy = {
  lang: "it",
  languageLabel: "Lingua",
  steps: [
    "Preparati",
    "Il tuo numero",
    "Cosa mostra Meta",
    "Collega",
    "Configura",
    "Prova",
  ],
  progress: (step: number, total: number) => `Passaggio ${step} di ${total}`,
  back: "Indietro",
  stepStates: { done: "Fatto: ", now: "Ora: ", next: "Dopo: " },
  copyLabels: {
    copy: "Copia",
    copied: "Copiato",
    failed: "Copia non riuscita",
  },

  founder: {
    stuck: "Ti sei bloccato a un certo punto?",
    write: "Scrivi a Santi",
    who: ", che ha creato Eccos. Ti risponde lui in persona.",
    stillStuck: "Ancora bloccato? Scrivimi.",
    sortIt:
      "Sono Santi e ho creato Eccos. Raccontami cosa è successo e lo risolviamo insieme.",
  },

  ready: {
    title: "Colleghiamo il tuo numero WhatsApp",
    lead: "Ci vogliono circa cinque minuti. Non serve una carta.",
    computerTitle: "Va meglio da un computer",
    computerBody:
      "Se il numero è su questo telefono, Meta mostra un codice quadrato da scansionare con il telefono. Un telefono non può scansionare il proprio schermo.",
    copyLink: "Copia il link per aprirlo lì",
    needsLabel: "Tieni pronte queste tre cose",
    needs: [
      {
        title: "Un account Facebook",
        body: "Va bene quello personale. WhatsApp è di Meta, che lo usa per sapere chi sei. Non viene pubblicato niente.",
      },
      {
        title: "Il telefono con il numero, accanto a te",
        body: "Meta ti chiederà di scansionare un codice con il telefono, oppure gli invierà un codice via SMS o chiamata.",
      },
      {
        title: "Un numero che nessun altro servizio WhatsApp sta usando",
        body: "Un chatbot, un CRM o un'agenzia ha già collegato questo numero? Chiedigli prima di liberarlo. Se lo usi solo sul telefono, va tutto bene.",
      },
    ],
    ownership: "Il tuo numero e il tuo account Meta restano tuoi.",
    continue: "Ce le ho, continua",
    continueHere: "\u00a0qui",
  },

  path: {
    title: "Dove usi questo numero oggi?",
    lead: "Scegli quella giusta. Non puoi cambiarla una volta aperta la finestra di Meta.",
    businessApp: {
      title: "Nell'app WhatsApp Business sul mio telefono",
      detail:
        "Continui a usare l'app esattamente come oggi. Eccos lavora accanto a lei.",
    },
    newNumber: {
      title: "È un numero nuovo, oppure non è su WhatsApp",
      detail: "Meta lo verifica con un codice via SMS o chiamata.",
      warn: "Un numero che oggi è su WhatsApp smette di funzionare nell'app.",
    },
    notSure: "Non sai quale app hai?",
    check: "Aiutami a controllare",
  },

  icon: {
    title: "Quale icona di WhatsApp hai sul telefono?",
    lead: "Guarda l'app che apri per rispondere ai tuoi clienti.",
    regular: {
      title: "Una cornetta dentro un fumetto",
      name: "L'app si chiama WhatsApp.",
    },
    business: {
      title: "Una lettera B dentro un fumetto",
      name: "L'app si chiama WhatsApp Business.",
    },
    moveTitle: "Allora sposta prima il numero su WhatsApp Business",
    moveBody:
      "Meta collega solo l'app Business. Lo spostamento richiede circa dieci minuti e le tue chat vengono con te.",
    moveSteps: [
      { text: "Installa WhatsApp Business dallo store del telefono." },
      {
        text: "Aprila e accedi con lo stesso numero.",
        note: "Ti propone di portare le tue chat.",
      },
      {
        text: "Usala come al solito.",
        note: "Spesso Meta chiede circa una settimana di uso normale prima di farti collegare.",
      },
    ],
    movedContinue: "L'ho spostato, continua",
    continue: "Continua",
  },

  brief: {
    title: "Ecco cosa ti chiederà Meta",
    lead: "Meta si apre in una sua piccola finestra. Mostra quattro schermate, in quest'ordine. Leggile una volta, così niente ti coglie di sorpresa.",
    newNumberWarnLead: "Questo numero è su WhatsApp oggi?",
    newNumberWarn:
      "Smetterà di funzionare nell'app quando finisci. Se vuoi tenere l'app, torna indietro e scegli l'altra opzione.",
    ready: "Pronto. Meta si apre nella sua finestra.",
    keepOpen: "Tieni aperta questa pagina.",
    open: "Apri Meta",
  },

  screens: {
    login: {
      title: "Accedi con Facebook",
      body: "Usa il tuo account. Se ti chiede “Continua come…?”, rispondi di sì.",
    },
    business: {
      title: "Scegli la tua azienda",
      body: "Meta la chiama “portfolio aziendale”. Scegli la tua dall'elenco. Se l'elenco è vuoto, creane una con il nome della tua attività.",
    },
    qr: {
      title: "Scansiona un codice quadrato con il telefono",
      body: "Meta invia un messaggio alla tua app WhatsApp Business. Aprilo, tocca il pulsante e punta il telefono verso il codice sullo schermo del computer.",
      accessCode:
        "Se il codice non si scansiona, scegli “Usa un codice di accesso” nella stessa schermata.",
    },
    history: {
      title: "Decidi cosa fare con le vecchie chat",
      body: "Rispondi di sì per vedere anche le tue chat recenti in Eccos. Rispondi di no per partire da oggi. Funzionano entrambe, e il telefono conserva tutto in ogni caso.",
    },
    details: {
      title: "Scrivi il tuo numero e il nome della tua attività",
      body: "Scrivi il numero con il prefisso internazionale. Il nome è quello che vedranno i tuoi clienti, quindi usa il nome reale della tua attività.",
    },
    code: {
      title: "Inserisci il codice che ti invia Meta",
      body: "Scegli SMS o chiamata. Un codice di sei cifre arriva sul telefono in pochi secondi. Scrivilo nella finestra di Meta.",
    },
  },

  preflight: {
    question:
      "Hai usato questo numero con un altro strumento WhatsApp o una funzione di Meta?",
    no: "No",
    yes: "Sì, o non sono sicuro",
    lead: "Meta rifiuta un numero ancora legato a una di queste cose, e ne mostra solo una alla volta. Elimina subito quelle che ti riguardano, tutte insieme:",
    items: [
      {
        title: "L'agente IA di Meta nell'app WhatsApp Business",
        shows: "Meta dice che è collegato a Meta Business Agent (#3441060)",
        how: "Nell'app: Strumenti, poi Meta Business Agent, poi Impostazioni delle risposte, poi Disconnetti l'IA.",
      },
      {
        title: "Una Pagina Facebook collegata al numero",
        shows: "Meta dice che è già collegato a una Pagina Facebook (#2655123)",
        how: "Nell'app: Impostazioni, poi Strumenti per l'azienda, poi Facebook e Instagram, poi Rimuovi WhatsApp (o Scollega). Il pulsante WhatsApp della Pagina smette di funzionare. Le tue chat restano.",
      },
      {
        title:
          "Una copia non verificata in un altro account WhatsApp, come un'app di prova di uno sviluppatore",
        shows: "Meta mostra il numero in grigio: “Non idoneo” (#2655122)",
        how: "Nelle impostazioni aziendali: Account, poi Account WhatsApp, poi quell'account, poi Linked WhatsApp accounts, poi Scollega. Poi, nella finestra di Meta, scegli “Inserisci un nuovo numero” e scrivilo.",
      },
      {
        title:
          "Un altro fornitore WhatsApp, come un chatbot, un CRM o un'agenzia",
        shows: "Meta dice che è in un account WhatsApp Business di un portfolio che non gestisci (#3441067)",
        how: "Chiedigli di liberare il numero dal suo account WhatsApp e aspetta la sua conferma.",
      },
    ],
  },

  live: {
    kicker: "In diretta",
    opening: "Apertura della finestra di Meta",
    open: "La finestra di Meta è aperta",
    lead: "Finisci lì. Questo elenco si aggiorna da solo, non devi cliccare niente qui.",
    slowTitle: "Non vedi la finestra di Meta?",
    slowBody:
      "Potrebbe essere nascosta dietro questa. Cerca una seconda finestra del browser. Se non si è aperto niente, il browser l'ha bloccata, e si risolve in fretta.",
    showFix: "Mostrami come risolvere",
    fixLast: "Clicca di nuovo Apri Meta, qui sotto.",
    cancel: "Annulla e torna indietro",
    reopen: "Apri di nuovo Meta",
    stuck: "Bloccato dentro Meta?",
    stuckItems: {
      qr: {
        title: "Il codice QR non si scansiona",
        body: "Scegli “Usa un codice di accesso” nella stessa schermata.",
      },
      greyed: {
        title: "Il mio numero è in grigio o non è nell'elenco",
        body: "Scegli “Inserisci un nuovo numero” e scrivilo a mano.",
      },
      error: {
        title: "Meta mostra un errore",
        body: "Annota il codice (#…), poi chiudi la finestra di Meta. Questa pagina ti mostra come risolvere.",
      },
    },
    rows: {
      opened: [
        "La finestra di Meta si è aperta",
        "La finestra di Meta si apre",
      ] as Pair,
      finished: [
        "Hai finito le quattro schermate di Meta",
        "Finisci le quattro schermate di Meta",
      ] as Pair,
      connected: [
        "Meta ha passato il tuo numero a Eccos",
        "Meta passa il tuo numero a Eccos",
      ] as Pair,
      first: [
        "Il tuo primo messaggio è arrivato",
        "Il tuo primo messaggio arriva",
      ] as Pair,
    },
    screens: {
      "business-app":
        "Accesso, scelta dell'azienda, scansione del codice, vecchie chat.",
      "new-number": "Accesso, scelta dell'azienda, numero e nome, il codice.",
    },
    waits:
      "Non possiamo vedere dentro la finestra di Meta, quindi questo passaggio aspetta te.",
    automatic: "Automatico. Ci vogliono pochi secondi.",
    firstAfter:
      "Ancora un minuto. Scegli cosa vuoi fare e lo proviamo insieme.",
    firstBefore: "L'ultimo passaggio. Lo facciamo insieme.",
  },

  connected: {
    kicker: "Collegato",
    title: "Il tuo numero è collegato",
    yourNumber: "Il tuo numero",
    isNow: " ora è su Eccos.",
    nothingChanged: " Sul tuo telefono non è cambiato niente.",
    stays: "Il tuo numero resta collegato anche se lasci questa pagina.",
    continue: "Continua",
  },

  popupFix: {
    clickIcon: "Clicca questa icona",
    whatToDo: "Cosa fare",
    icon: "Clicca la piccola icona di una finestra con una croce.",
    iconNote:
      "È in alto in questa finestra, all'estremità destra della barra con l'indirizzo web.",
    allow: (host: string) =>
      `Scegli “Consenti sempre popup e reindirizzamenti da ${host}”, poi Fine.`,
    last: "Clicca il pulsante verde qui sotto.",
    noIcon:
      "Apri l'icona del lucchetto a sinistra della barra degli indirizzi, poi Impostazioni sito, e imposta Popup e reindirizzamenti su Consenti. Poi clicca il pulsante verde.",
    thisSite: "questo sito",
  },

  trouble: {
    notConnected: "Non collegato",
    notYet: "Non ancora collegato",
    notOpened: "Meta non si è aperto",
    notFinished: "Non finito",
    notHere: "Non collegato qui",
    whatToDo: "Cosa fare",
    otherNumber: "Usa un altro numero",
    fixedRetry: "Ho risolto, apri di nuovo Meta",
    tryAgain: "Riprova",
    startAgain: "Ricomincia",
    openAgain: "Apri di nuovo Meta",
    noIconLink: "Non vedo quell'icona",
    somethingElse: "È successo qualcos'altro?",
    oneAtATime: (others: string) =>
      `Meta mostra un blocco alla volta. Elimina subito anche questi, se ti riguardano: ${others}.`,
    blockerNames: {
      "meta-ai": "l'agente IA di Meta",
      page: "una Pagina Facebook collegata",
      unverified: "una copia non verificata in un altro account WhatsApp",
      provider: "un altro fornitore WhatsApp",
    },

    provider: {
      title: "Un altro fornitore ha ancora questo numero",
      body: "Meta dice che il numero è già collegato tramite un altro servizio WhatsApp. Di solito è un chatbot, un CRM o un'agenzia che hai usato prima. Solo loro possono liberarlo.",
      steps: [
        {
          text: "Scrivi a quel fornitore e chiedigli di liberare il tuo numero dal suo account WhatsApp.",
        },
        {
          text: "Aspetta la sua conferma.",
          note: "Può volerci un giorno o due.",
        },
        {
          text: "Torna qui e apri di nuovo Meta.",
          note: "Qui non si perde niente.",
        },
      ],
      copyRelease: "Copia un messaggio da mandargli",
      release:
        "Buongiorno. Stiamo trasferendo il nostro numero WhatsApp a un altro fornitore. Potete liberarlo dal vostro account WhatsApp Business, così possiamo collegarlo lì? Meta indica che è ancora nel vostro portfolio aziendale (errore 3441067). Grazie mille.",
    },
    regularApp: {
      title: "Questo numero è su WhatsApp normale, non su WhatsApp Business",
      body: "Meta può collegare solo l'app Business. Il tuo numero non ha niente che non va. Serve solo spostarlo prima, e le tue chat vengono con te.",
      steps: [
        {
          text: "Sul telefono, installa l'app chiamata WhatsApp Business.",
          note: "La sua icona ha una lettera B.",
        },
        {
          text: "Aprila e accedi con questo stesso numero.",
          note: "Rispondi di sì quando ti propone di portare le tue chat.",
        },
        {
          text: "Usala come al solito per circa una settimana.",
          note: "Meta chiede un po' di uso normale prima di far collegare un numero.",
        },
        { text: "Torna qui." },
      ],
      retry: "L'ho spostato, riprova",
    },
    pin: {
      title: "Meta ha chiesto un PIN di sei cifre",
      body: "È il PIN della “verifica in due passaggi” del tuo numero WhatsApp. Qualcuno l'ha impostato in passato: forse tu, forse un servizio che hai usato prima. Non è il codice che Meta invia via SMS.",
      casesLabel: "Qual è il tuo caso?",
      cases: [
        {
          title: "Conosco il PIN",
          body: "Ricomincia e scrivilo quando Meta lo chiede.",
        },
        {
          title: "L'ho dimenticato, e il numero è sul mio telefono",
          body: "Apri WhatsApp Business sul telefono. Vai in Impostazioni, poi Account, poi Verifica in due passaggi. Tocca Disattiva, oppure Modifica PIN. Poi ricomincia.",
        },
        {
          title: "L'ha impostato un altro servizio",
          body: "Chiedigli di disattivare la verifica in due passaggi per il tuo numero, o di darti il PIN. Se non rispondono, scrivimi qui sotto.",
        },
      ],
    },
    popup: {
      title: "Il browser ha bloccato la finestra di Meta",
      body: "I browser bloccano le nuove finestre per proteggerti. Basta consentirlo una volta per questo sito. Non c'è niente di rotto.",
    },
    "meta-ai": {
      title: "L'agente IA di Meta è attivo nella tua app WhatsApp Business",
      body: "Meta non permette al suo agente IA e a un collegamento come Eccos di condividere un numero, quindi devi sceglierne uno. Disattivando l'agente tieni le tue chat e l'app.",
      steps: [
        {
          text: "Nell'app WhatsApp Business, apri Strumenti, poi Meta Business Agent.",
          note: "È in Strumenti, non in Impostazioni.",
        },
        { text: "Apri Impostazioni delle risposte." },
        {
          text: "Tocca Disconnetti l'IA.",
          note: "Su iPhone si chiama Elimina il tuo agente IA.",
        },
        {
          text: "Conferma con Disconnetti ed elimina la mia IA.",
          link: { href: META_AI_FAQ, label: "Guida di Meta" },
        },
      ],
    },
    unverified: {
      title:
        "Il tuo numero si trova, non verificato, in un altro account WhatsApp",
      body: "Meta mostra il numero in grigio (“Non idoneo”) perché una sua copia non completata è in un altro account WhatsApp della tua azienda, di solito un'app di prova di uno sviluppatore. Rimuovere quella copia non fa perdere niente.",
      steps: [
        {
          text: "Apri le impostazioni aziendali di Meta.",
          link: {
            href: BUSINESS_SETTINGS,
            label: "business.facebook.com/settings",
          },
        },
        {
          text: "Vai in Account, poi Account WhatsApp, e apri l'account che contiene la copia non verificata.",
          note: "Non quello con il nome della tua attività che usi ogni giorno.",
        },
        { text: "Apri la scheda Linked WhatsApp accounts." },
        {
          text: "Sulla riga del tuo numero, segnata come non verificata, apri il menu ⋯ e scegli Scollega.",
        },
        {
          text: "Apri di nuovo Meta. Quando elenca i numeri, scegli “Inserisci un nuovo numero” e scrivi il tuo a mano.",
        },
      ],
    },
    page: {
      title: "Il tuo numero è collegato a una Pagina Facebook",
      body: "Meta non collega un numero che è il numero WhatsApp di una Pagina Facebook. Scollegandolo smettono di funzionare il pulsante WhatsApp della Pagina e le inserzioni che aprono WhatsApp. Le tue chat e i tuoi contatti restano.",
      steps: [
        {
          text: "Se l'errore di Meta mostra un link per scollegare il tuo account, usalo.",
        },
        {
          text: "Altrimenti, nell'app WhatsApp Business: Impostazioni, poi Strumenti per l'azienda, poi Facebook e Instagram, poi Rimuovi WhatsApp (o Scollega).",
        },
        { text: "Apri di nuovo Meta." },
      ],
      alternative:
        "Vuoi comunque un pulsante WhatsApp sulla Pagina? Collega un altro numero alla Pagina, oppure mettici un link wa.me con il tuo numero.",
    },
    pairing: {
      title:
        "Meta non è riuscito a raggiungere l'app WhatsApp Business sul tuo telefono",
      body: "Nel passaggio del codice QR, Meta abbina il tuo telefono al collegamento. Non funziona se l'app è chiusa, in standby o non aggiornata.",
      steps: [
        { text: "Aggiorna WhatsApp Business dallo store del telefono." },
        {
          text: "Apri l'app e tienila aperta, con lo schermo acceso, finché la finestra di Meta non ha finito.",
        },
        {
          text: "Apri di nuovo Meta. Se il codice QR non si scansiona, scegli “Usa un codice di accesso” nella stessa schermata.",
          note: "Poi segui i passaggi di Meta per inserire il codice nell'app WhatsApp Business.",
        },
      ],
    },
    retry: {
      title: "Nessun problema, non è cambiato niente",
      body: "Meta ricorda quasi tutto quello che hai scritto. Riaprila e continua da dove eri rimasto.",
      steps: [
        { text: "Facebook non ti ha fatto entrare? In una nuova scheda, accedi prima a facebook.com.", note: "Se Facebook ti chiede di confermare che sei tu, completa lì." },
        { text: "Torna a questa scheda e apri di nuovo Meta." },
      ],
    },
    refused: {
      title: "Meta non usa un numero ancora legato a qualcos'altro",
      body: "Trova qui sotto il messaggio che ti ha mostrato Meta e rimuovi quel collegamento. Meta ne mostra solo uno alla volta, quindi rimuovi anche gli altri che ti riguardano.",
    },
    closedQr: {
      title: "La finestra di Meta si è chiusa al passaggio del codice QR",
      body: "Non è cambiato niente. Se il codice non si è scansionato, la stessa schermata offre un altro modo per entrare.",
      steps: [
        {
          text: "Apri di nuovo Meta e vai avanti fino alla schermata del codice QR.",
        },
        {
          text: "Scegli “Usa un codice di accesso”.",
          note: "Poi segui i passaggi di Meta per inserire il codice nell'app WhatsApp Business.",
        },
        {
          text: "Il numero è sul telefono su cui stai leggendo questo?",
          note: "Fallo invece da un computer. Un telefono non può scansionare il proprio schermo.",
        },
      ],
      activity:
        "Meta ha detto che il numero non ha abbastanza attività? Usalo nell'app WhatsApp Business per circa una settimana, poi riprova.",
    },
    picker: {
      title: "Quale messaggio ha mostrato Meta?",
      body: "La finestra di Meta si è chiusa prima della fine. Non è cambiato niente, il tuo numero funziona come prima. Scegli cosa hai visto e ti mostriamo come risolvere.",
      label: "Cosa hai visto?",
      options: {
        retry: "L'ho chiusa, o non sono riuscito ad accedere a Facebook",
        refused: "Meta ha detto che il mio numero non si può usare",
        pairing: "Il codice QR o l'abbinamento con il telefono non ha funzionato",
        other: "Altro",
      },
    },
    failTitle: "Il collegamento non è stato completato",
    workspaceTitle: "Questo numero è già nel tuo altro workspace",
  },

  signupErrors,
  unknownSignupError: "Meta non ha collegato il numero",
  unknownSignupBody:
    "La finestra di Meta è stata chiusa prima di collegare un numero. Non è cambiato niente. Ricomincia quando sei pronto.",

  write: {
    title: "Scrivimi e lo risolviamo insieme",
    lead: "Sono Santi. Ho creato Eccos e leggo ogni messaggio personalmente. Non servono le parole giuste. Raccontami cosa hai visto.",
    label: "Cosa è successo?",
    technicalLead: "Aggiungiamo noi la parte tecnica.",
    technicalRest: "Santi vedrà questo accanto al tuo messaggio:",
    opens: "La tua app di posta si apre con tutto pronto.",
    send: "Invia a Santi",
  },
};
