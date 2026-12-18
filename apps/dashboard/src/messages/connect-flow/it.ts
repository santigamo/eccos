import type { SignupErrorCode, SignupErrorCopy } from "../../lib/connect-result";
import type { ConnectCopy } from "./en";

const signupErrors: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": { title: "Un altro portfolio aziendale ha questo numero", body: "Chiedi al tuo vecchio fornitore WhatsApp di liberarlo, poi ricomincia." },
  "3441069": { title: "Questo numero è sull'app WhatsApp normale", body: "Spostalo sull'app WhatsApp Business, oppure usa un altro numero." },
  "3441070": { title: "Questo numero è già in uso su WhatsApp", body: "Ricomincia con l'opzione dell'app Business, oppure usa un altro numero." },
  "3441072": { title: "Questo numero è sull'app WhatsApp Business", body: "Ricomincia con l'opzione dell'app Business, oppure usa un altro numero." },
  "3441090": { title: "Un altro account del tuo portfolio ha questo numero", body: "Rimuovilo da quell'account in WhatsApp Manager, poi ricomincia." },
  "3441071": { title: "Il tuo account Facebook richiede l'autenticazione a due fattori", body: "Attivala nelle impostazioni di sicurezza di Facebook, poi ricomincia." },
  "3441075": { title: "La verifica in due passaggi è attiva su questo numero", body: "Disattiva il PIN WhatsApp del numero, poi ricomincia." },
  "2655145": { title: "Meta ha limitato il tuo account Facebook", body: "Controlla nell'assistenza per le aziende di Meta, oppure chiedi a un collega di collegare il numero." },
  "2655123": { title: "Una Pagina Facebook è collegata a questo numero", body: "Scollega la Pagina dal numero, oppure usa un altro numero." },
  "2655082": { title: "Una Pagina Facebook è collegata a questo numero", body: "Scollega la Pagina dal numero, oppure usa un altro numero." },
  "3441093": { title: "Questo numero si sta ancora scollegando", body: "Riprova più tardi, perché può volerci più di un giorno." },
  "2494064": { title: "Questo numero è registrato altrove su WhatsApp", body: "Rimuovilo dall'altra app o dall'altro fornitore, oppure usa un altro numero." },
};

/** The connect flow, in Italian (informal). */
export const it: ConnectCopy = {
  lang: "it",
  languageLabel: "Lingua",
  steps: ["Inizia", "Meta", "Configura", "Prova"],
  progress: (step: number, total: number) => `Passaggio ${step} di ${total}`,
  back: "Indietro",
  /** What a screen reader hears for a live step's state, which is only drawn. */
  stepper: { done: "Fatto: ", now: "Ora: ", next: "Poi: " },
  copyLabels: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
  founder: { stuck: "Bloccato?", write: "Scrivi a Santi" },

  start: {
    title: "Collega il tuo WhatsApp",
    line: "Cinque minuti, e il tuo numero resta tuo.",
    needs: [{ label: "Il tuo Facebook" }, { label: "Il telefono a portata" }],
    where: { label: "Dov'è il tuo numero?" },
    businessApp: { label: "Su WhatsApp Business", line: "L'app continua a funzionare." },
    newNumber: {
      label: "È un numero nuovo",
      line: "Meta invia un codice via SMS.",
      warn: "Se è su WhatsApp, l'app smette di funzionare.",
    },
    regular: { action: "Ho WhatsApp normale" },
    open: { action: "Apri Meta" },
    ready: { line: "Pronto. Clicca di nuovo per aprire Meta." },
    computer: { label: "Meglio da un computer", action: "Copia il link" },
    check: {
      label: "Prima di aprire Meta",
      line: "Meta segnala un problema per tentativo. Controllali tutti e cinque prima.",
      answers: { yes: "Sì", no: "No", unsure: "Non so" },
      how: { action: "Come lo controllo?" },
      release: { action: "Farlo liberare" },
      items: {
        admin: {
          line: "Il mio Facebook è admin del portfolio aziendale",
          detail: "In Impostazioni aziendali, sotto Persone, il tuo accesso deve essere “Accesso completo”. Non hai ancora un portfolio? Meta ti permette di crearne uno.",
        },
        app: { line: "WhatsApp Business è aggiornato", detail: "Aggiornalo dall'App Store o da Google Play." },
        "meta-ai": { line: "Meta Business Agent è disattivato nell'app" },
        page: { line: "Il numero non è collegato a una Pagina Facebook" },
        provider: {
          line: "Il numero non è con un altro fornitore",
          detail: "È mai stato collegato a un chatbot, un CRM, un'agenzia o un altro fornitore dell'API di WhatsApp? Allora probabilmente è ancora lì.",
        },
      },
    },
  },

  /** Shown before Meta opens when the workspace cannot add a number; reconnecting one it has stays open. */
  subscription: {
    title: "I numeri nuovi richiedono un abbonamento",
    line: "Un numero già in questo spazio di lavoro si può ricollegare.",
  },

  live: {
    kicker: { label: "In diretta" },
    title: "Continua nella finestra di Meta",
    line: "Questa pagina si aggiorna da sola.",
    screens: {
      login: { label: "Accedi con Facebook" },
      business: { label: "Scegli la tua azienda" },
      qr: { label: "Scansiona il QR" },
      chats: { label: "Scegli le tue chat" },
      number: { label: "Scrivi il tuo numero" },
      code: { label: "Inserisci il codice" },
    },
    tips: {
      qr: { label: "Non si scansiona?", path: ["Usa un codice di accesso"] },
      greyed: { label: "Numero in grigio?", path: ["Inserisci un nuovo numero"] },
    },
    slow: { line: "Non vedi la finestra? Guarda dietro questa." },
    cancel: { action: "Annulla" },
    reopen: { action: "Riapri Meta" },
  },

  connected: {
    title: "Il tuo numero è collegato",
    yourNumber: { label: "Il tuo numero" },
    continue: { action: "Continua" },
    suspect: { line: "Meta ha rifiutato l'importazione della cronologia. Invia una prova prima di usarlo." },
    selfTest: {
      title: "Mandami un WhatsApp di prova",
      line: "Arriva al tuo cellulare personale e dimostra che il numero funziona.",
      phone: { label: "Il tuo cellulare personale", sample: "+39 312 345 6789" },
      send: { action: "Invia la prova" },
      sending: { label: "Invio in corso" },
      sent: { line: "Inviato. In attesa che arrivi al tuo telefono." },
      stalled: { line: "Meta non l'ha ancora confermato. Controlla il numero e rinvialo." },
      delivered: { line: "Consegnato. Il tuo numero funziona." },
      invalid: { line: "Scrivilo con il prefisso internazionale, iniziando con +." },
      business: { line: "È il numero che hai appena collegato. Usa il tuo personale." },
      noSample: { line: "Meta non ha creato il messaggio di esempio. Continua per un'altra prova." },
      failed: { line: "Non siamo riusciti a inviare la prova. Riprova tra un momento." },
      undelivered: (reason: string | null) => `Meta non l'ha consegnato${reason ? `: ${reason}` : ""}. Controlla il numero e riprova.`,
    },
  },

  stuck: {
    title: "Dove ti sei bloccato?",
    line: "Non è cambiato niente sul tuo numero.",
    tiles: {
      login: { label: "L'accesso a Facebook" },
      qr: { label: "Il codice QR" },
      refused: { label: "Meta ha rifiutato il numero" },
    },
    reopen: { action: "Riapri Meta" },
    otherNumber: { action: "Usa un altro numero" },
    other: { action: "Altro" },
    stillOpen: { line: "Sei ancora nella finestra di Meta o hai finito?", action: "Vedi cosa fare" },
  },

  lost: {
    title: "Eccos ha perso la finestra di Meta",
    line: "Potrebbe essere ancora aperta. Se sì, puoi finire lì.",
    label: "Hai finito su Meta?",
    finished: { action: "Sì, ho finito" },
    reopen: { action: "No, riapri Meta" },
    told: {
      title: "Il tuo numero non è ancora collegato",
      line: "Quello che hai fatto su Meta non è arrivato a Eccos.",
      detail: "Prova a ripetere il collegamento in un altro browser.",
      copy: { action: "Copia indirizzo" },
      back: { action: "Indietro, non ho finito" },
      again: "Se succede di nuovo,",
      write: { action: "scrivici" },
    },
  },

  said: {
    title: "Cosa diceva Meta?",
    line: "Tocca quello che hai visto.",
    tiles: {
      "meta-ai": { label: "Meta Business Agent" },
      page: { label: "Pagina Facebook" },
      provider: { label: "Un altro portfolio aziendale" },
      unverified: { label: "Numero in grigio / Non idoneo" },
    },
  },

  fix: {
    done: { action: "Fatto, apri Meta" },
    reopen: { action: "Riapri Meta" },
    otherNumber: { action: "Usa un altro numero" },
    seeAlso: { label: "Vedi anche:" },
    stepByStep: { label: "Vedi passo per passo" },
    platforms: { android: "Android", iphone: "iPhone" },
    places: {
      app: { label: "Nell'app WhatsApp Business" },
      computer: { label: "Sul computer" },
      meta: { label: "Nella finestra di Meta" },
    },
    openSettings: { action: "Apri Impostazioni aziendali" },
    openFacebook: { action: "Apri facebook.com" },
    copyRelease: { action: "Copia un messaggio" },
    release:
      "Buongiorno. Stiamo spostando il nostro numero WhatsApp a un altro fornitore. Potete liberarlo dal vostro account WhatsApp Business, così possiamo collegarlo lì? Meta indica che è ancora nel vostro portfolio aziendale (errore 3441067). Grazie mille.",
    failTitle: "Il collegamento non è terminato",
    workspaceTitle: "Questo numero è nel tuo altro spazio",
  },

  cards: {
    "meta-ai": {
      title: "Disconnetti l'IA di Meta",
      line: "Le tue chat e l'app restano.",
      where: "app",
      path: ["Strumenti", "Meta Business Agent", "Impostazioni delle risposte", "Disconnetti l'IA"],
      iphone: ["Strumenti", "Meta Business Agent", "Impostazioni delle risposte", "Elimina il tuo agente IA"],
      detail: "È in Strumenti, non in Impostazioni. Conferma con “Disconnetti ed elimina la mia IA”. Guida di Meta: faq.whatsapp.com/1326310392254030.",
    },
    page: {
      title: "Scollega la Pagina Facebook",
      line: "Il pulsante WhatsApp della Pagina smetterà di funzionare.",
      where: "app",
      path: ["Impostazioni", "Strumenti per l'azienda", "Facebook e Instagram", "Rimuovi WhatsApp"],
      detail: "Se l'errore di Meta mostra un link per scollegare, usalo. Vuoi comunque WhatsApp sulla Pagina? Collega un altro numero o aggiungi un link wa.me.",
    },
    provider: {
      title: "Un altro fornitore ha il tuo numero",
      line: "Chiedigli di liberarlo; ci vogliono uno o due giorni.",
    },
    unverified: {
      title: "Scollega la copia non verificata",
      line: "Poi scrivi il numero a mano in Meta.",
      where: "computer",
      // Meta shows this tab in English in every language (checked in its UI, 2026-11-30).
      path: ["Account WhatsApp", "Il tuo account di prova", "Linked WhatsApp accounts", "Scollega"],
      detail: "Una copia non finita è in un altro account WhatsApp della tua azienda, spesso un'app di prova. Poi, quando Meta elenca i numeri, scegli “Inserisci un nuovo numero”.",
    },
    qr: {
      title: "Usa un codice invece del QR",
      line: "Tieni WhatsApp Business aperta sul telefono.",
      where: "meta",
      path: ["Usa un codice di accesso"],
      detail: "Il numero è sul telefono da cui stai leggendo? Usa un computer. Meta dice che il numero ha poca attività? Usa prima l'app per circa una settimana.",
    },
    login: {
      title: "Prima accedi a Facebook",
      line: "Poi torna qui e riapri Meta.",
    },
    pin: {
      title: "Meta chiede il PIN a sei cifre",
      line: "È la verifica in due passaggi, non il codice SMS.",
      where: "app",
      path: ["Impostazioni", "Account", "Verifica in due passaggi", "Disattiva"],
      detail: "L'ha impostato un altro servizio? Chiedigli di disattivarla o di darti il PIN.",
    },
    "regular-app": {
      title: "Passa prima a WhatsApp Business",
      line: "Le tue chat vengono con te.",
      detail: "Installa WhatsApp Business, accedi con lo stesso numero e porta le tue chat. Meta spesso vuole circa una settimana di uso normale prima di collegarlo.",
    },
    "portfolio-limit": {
      title: "Scegli il portfolio aziendale che hai già",
      line: "Meta non ti lascia crearne un altro.",
      where: "meta",
      detail: "Meta limita quanti portfolio può creare una persona. Quando Meta chiede il portfolio aziendale, scegline uno esistente. Nessuno va bene? Eliminane uno inutilizzato in Impostazioni aziendali; l'eliminazione diventa definitiva dopo 24 ore.",
    },
    popup: {
      title: "Il browser ha bloccato Meta",
      line: "Consenti i popup per questo sito, una volta.",
      path: ["Icona popup bloccato", "Consenti sempre", "Fine"],
      detail: "Nessuna icona a destra della barra degli indirizzi? Apri il lucchetto a sinistra, poi Impostazioni sito, e imposta Popup e reindirizzamenti su Consenti.",
    },
  },

  signupErrors,
  unknownSignupError: { title: "Meta non ha collegato il numero", line: "Riapri Meta, oppure scrivici." },

  write: {
    title: "Scrivimi, lo risolviamo",
    line: "Sono Santi e leggo personalmente ogni messaggio.",
    field: { label: "Cosa è successo?" },
    technical: { label: "Santi vede anche:" },
    send: { action: "Invia a Santi" },
  },
};
