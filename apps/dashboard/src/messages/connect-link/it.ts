import type { ConnectLinkCopy } from "./en";

const PAGE_LINKED = {
  title: "Una Pagina Facebook è collegata a questo numero",
  body: "In Meta Business Suite, rimuovila da Impostazioni, Account, Pagine, poi torna a questo stesso link.",
};
const NOT_FROM_APP = {
  title: "Questo link non può collegare il tuo numero",
  body: "Non dipende da te. Copia l'errore qui sotto e mandalo a chi ti ha inviato il link.",
};

const signupErrors: ConnectLinkCopy["signupErrors"] = {
  "3441067": {
    title: "Un altro portfolio aziendale ha questo numero",
    body: "Di solito è il tuo vecchio fornitore WhatsApp. Chiedigli di liberare il numero, poi torna a questo stesso link.",
  },
  "3441069": {
    title: "Questo numero è sull'app WhatsApp normale",
    body: "Spostalo sull'app WhatsApp Business, poi torna a questo stesso link.",
  },
  "3441070": NOT_FROM_APP,
  "3441072": NOT_FROM_APP,
  "3441090": {
    title: "Un altro account del tuo portfolio ha questo numero",
    body: "Rimuovilo da quell'account in WhatsApp Manager, poi torna a questo stesso link.",
  },
  "3441071": {
    title: "Il tuo account Facebook richiede l'autenticazione a due fattori",
    body: "La richiede il portfolio che possiede questo numero. Attivala nelle impostazioni di sicurezza di Facebook, poi torna a questo stesso link.",
  },
  "3441075": {
    title: "La verifica in due passaggi è attiva su questo numero",
    body: "È il PIN WhatsApp del numero, non l'accesso a Facebook. Disattivalo, poi torna a questo stesso link.",
  },
  "2655145": {
    title: "Meta ha limitato il tuo account Facebook",
    body: "Controlla la limitazione nell'assistenza per le aziende di Meta, oppure chiedi a un collega di aprire questo link.",
  },
  "2655123": PAGE_LINKED,
  "2655082": PAGE_LINKED,
  "3441093": {
    title: "Questo numero si sta ancora scollegando",
    body: "Può volerci da qualche minuto a più di un giorno. Torna a questo stesso link più tardi.",
  },
  "2494064": {
    title: "Questo numero è registrato su un altro servizio WhatsApp",
    body: "Di solito è un altro fornitore WhatsApp. Chiedigli di liberarlo, poi torna a questo stesso link.",
  },
};

/** The connection-link landing page, in Italian (informal). */
export const it: ConnectLinkCopy = {
  lang: "it",
  languageLabel: "Lingua",
  pageTitle: "Collega il tuo numero WhatsApp",
  summary: "Collega il numero che la tua azienda usa nell'app WhatsApp Business. Ci vogliono circa 5 minuti.",
  loading: "Controllo il link…",
  intro: [" ti chiede di collegare a ", " il numero della tua app WhatsApp Business. L'app continua a funzionare come sempre."],
  sessionIntro: ["Collega a ", " il numero della tua app WhatsApp Business. L'app continua a funzionare come sempre."],
  beforeTitle: "Ti serve",
  before: ["Aprilo da un computer, con il telefono a portata di mano per scansionare un codice QR", "Un account Facebook (va bene il tuo personale)"],
  release: {
    lead: "Hai usato questo numero con un altro fornitore WhatsApp?",
    rest: "Chiedi prima di liberarlo.",
  },
  button: "Collega con Meta",
  ownership: "Il tuo numero e il tuo account Meta restano tuoi.",
  newNumber: {
    action: "Collega un numero nuovo",
    line: "Per un numero che non è su WhatsApp. Meta gli invia un codice via SMS.",
    onApp: {
      title: "Questo numero è sull'app WhatsApp Business",
      body: "Usa il pulsante Collega con Meta, oppure un numero che non è su WhatsApp.",
    },
  },
  back: "Torna indietro senza collegare",
  returning: "Ti stiamo riportando indietro…",
  preparing: "Preparazione…",
  connecting: "Collegamento…",
  connectedTitle: "Collegato.",
  connected: (phone, workspace) =>
    `${phone ?? "Il tuo numero"} ora funziona con ${workspace}. Sul telefono non cambia nulla. Puoi chiudere questa pagina.`,
  leftOut: (inviter) => `Alcuni numeri sono rimasti fuori: questo spazio di lavoro non può aggiungere nuovi numeri in questo momento. Dillo a ${inviter}.`,
  pending: (inviter) =>
    `Il tuo account WhatsApp è collegato, ma il numero non è ancora pronto. ${inviter} lo completerà. Puoi chiudere questa pagina.`,
  unknown: (inviter) =>
    `Stiamo controllando se il tuo numero è stato collegato. ${inviter} te lo confermerà. Non ricominciare.`,
  busy: "C'è già un collegamento in corso con questo link. Aspetta un minuto, poi ricomincia.",
  notPrepared: "Non è stato possibile preparare il collegamento. Chiudi la finestra di Meta e ricomincia.",
  cancelled: "Non è stato collegato nulla. Puoi ricominciare con lo stesso link.",
  lost: {
    title: "Eccos ha perso la finestra di Meta",
    line: "Potrebbe essere ancora aperta. Se sì, puoi finire lì.",
    question: "Hai finito su Meta?",
    finished: "Sì, ho finito",
    reopen: "No, riapri Meta",
    stillOpen: { line: "Sei ancora nella finestra di Meta o hai finito?", action: "Vedi cosa fare" },
    told: {
      title: "Il tuo numero non è ancora collegato",
      line: "Quello che hai fatto su Meta non è arrivato a Eccos.",
      detail: "Prova ad aprire di nuovo il link in un altro browser e a ripetere il collegamento.",
      copy: { action: "Copia link" },
      notFinished: "Indietro, non ho finito",
      again: (inviter: string) => `Se succede di nuovo, avvisa ${inviter}.`,
    },
  },
  signupErrors,
  unknownError: "Meta non ha collegato il numero",
  notConnected: "Non collegato",
  reported: (code, session) => (session ? `Errore di Meta ${code} · sessione ${session}` : `Errore di Meta ${code}`),
  copyLabels: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
  gone: (inviter) => `Questo link non funziona più. Chiedi a ${inviter} di mandartene uno nuovo.`,
  sender: "chi te l'ha inviato",
  owned: (inviter) => `L'account Meta di questo numero è già collegato altrove. Dillo a ${inviter}.`,
  noWaba: "Meta non ha condiviso nessun account WhatsApp. Ricomincia e completa tutti i passaggi nella finestra di Meta.",
  closed: (inviter) => `Questo spazio di lavoro non può aggiungere numeri in questo momento. Dillo a ${inviter}.`,
  failed: "Non è stato possibile completare il collegamento. Ricomincia con lo stesso link.",
  attemptExpired: "Quel tentativo ha richiesto troppo tempo. Ricomincia con lo stesso link.",
  popupBlocked: (host) => `Il browser ha bloccato la finestra di Meta. Consenti i popup per ${host}, poi clicca di nuovo.`,
  closeMeta: "Chiudi la finestra di Meta e riprova.",
  scriptBlocked: "Lo script di Meta non si è caricato. Disattiva ogni blocco su questa pagina e ricaricala.",
  unavailable: (inviter) => `Il collegamento non è disponibile in questo momento. Dillo a ${inviter}.`,
  limited: "Troppi tentativi. Aspetta qualche minuto, poi riapri il link.",
  unreachable: "Impossibile raggiungere Eccos. Controlla la connessione e ricarica la pagina.",
  mail: {
    notes: {
      connected: "Apri Numeri per scegliere dove inoltrare i suoi messaggi.",
      connected_partly:
        "Alcuni numeri sono rimasti fuori, perché questo spazio di lavoro non può aggiungere nuovi numeri in questo momento. Apri Numeri per vedere quali sono collegati.",
    },
    reasons: {
      unknown: "Il collegamento si è interrotto prima di conoscerne l'esito. Apri Numeri per vedere se il numero c'è.",
      pending: "Meta ha collegato l'account, ma il numero non è pronto. Apri Numeri per vedere cosa gli serve.",
      denied: "Meta ha chiuso il collegamento prima di associare un numero.",
      owned: "Quell'account WhatsApp Business è già collegato a un altro spazio di lavoro di Eccos.",
      no_waba: "L'accesso con Meta non ha condiviso nessun account WhatsApp Business.",
      subscription_required: "Questo spazio di lavoro non può aggiungere nuovi numeri.",
      failed: "Non è stato possibile completare il collegamento.",
    },
    connected: {
      subject: "Un numero è stato collegato a {{workspace}}",
      preheader: "Un numero è stato collegato tramite il tuo link di collegamento.",
      heading: "Un numero è stato collegato",
      lead: ["Un numero è stato collegato a ", " tramite il tuo link di collegamento."],
    },
    failed: {
      subject: "Un collegamento a {{workspace}} non è stato completato",
      preheader: "Il tuo link di collegamento è stato usato, ma il numero non è stato collegato.",
      heading: "Un collegamento non è stato completato",
      lead: ["Qualcuno ha usato il tuo link di collegamento per ", ", ma il numero non è stato collegato."],
    },
    open: "Apri Numeri",
    paste: "Se il pulsante non funziona, incolla questo nel browser:",
    why: "Ricevi questa email perché hai creato un link di collegamento per questo spazio di lavoro.",
    tagline: "Eccos · l'API ufficiale di WhatsApp Cloud, su un'infrastruttura tua.",
  },
};
