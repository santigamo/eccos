import type { TwoFactorCopy } from "./en";

export const it: TwoFactorCopy = {
  code: {
    appHint: "Inserisci il codice a 6 cifre della tua app di autenticazione.",
    backupHint: "Inserisci uno dei codici di backup che hai salvato quando hai configurato la verifica in due passaggi. Ognuno vale una sola volta.",
    codeLabel: "Codice",
    backupLabel: "Codice di backup",
    verify: "Verifica",
    verifying: "Verifica in corso…",
    turnOn: "Attiva",
    useApp: "Usa l'app di autenticazione",
    useBackup: "Usa un codice di backup",
  },

  errors: {
    unavailable: "Al momento non è possibile verificare il codice. Riprova.",
    locked: (minutes?: number) =>
      `Troppi codici errati. Aspetta ${minutes === undefined ? "qualche minuto" : minutes === 1 ? "1 minuto" : `${minutes} minuti`} e riprova.`,
    wrongPassword: "Questa password non è corretta.",
    expired: "Questo accesso è scaduto. Ricomincia con la tua password.",
    wrongCode: "Il codice non corrisponde. Controllalo e riprova.",
    signedOut: "Questa sessione non è più attiva. Ricarica la pagina e accedi.",
    used: "Questo codice è già stato usato. Aspetta che la tua app di autenticazione ne mostri uno nuovo.",
    notEnrolled: "La verifica in due passaggi non è ancora configurata su questo account. Completala in Impostazioni.",
    emailCodeJustSent: "Un codice è stato inviato meno di un minuto fa. Controlla la posta o aspetta e riprova.",
    emailCodeWrong: "Questo codice non è corretto o è scaduto. Invia un nuovo codice.",
    sendFailed: "Al momento non è possibile inviare il codice. Riprova.",
    startFailed: "Al momento non è possibile avviare la configurazione. Il tuo codice è ancora valido: riprova.",
  },

  signIn: { title: "Codice di verifica", startAgain: "Ricomincia" },

  panel: {
    title: "Verifica in due passaggi",
    description: "Un codice da un'app di autenticazione all'accesso. Serve per collegare numeri e per gestire chiavi API, membri e impostazioni dei webhook.",
    on: "Attiva",
    onNote: "Gli accessi a questo account richiedono un codice dalla tua app di autenticazione.",
  },

  setup: {
    password: "La tua password",
    emailCode: "Codice dalla tua email",
    emailHint: "Abbiamo inviato un codice al tuo indirizzo email. Vale una sola volta, per 10 minuti.",
    emailMe: "Inviami un codice via email",
    sending: "Invio in corso…",
    continue: "Continua",
    starting: "Avvio in corso…",
    sendNew: "Invia un nuovo codice",
    qr: "Codice QR per la tua app di autenticazione",
    scan: "Inquadra il codice con un'app di autenticazione, oppure inserisci questa chiave a mano.",
  },

  backup: {
    title: "Codici di backup",
    sheetTitle: "Salva i tuoi codici di backup",
    sheetDescription: "La verifica in due passaggi è attiva. Quello che stavi facendo continua appena li avrai salvati.",
    note: "La verifica in due passaggi è attiva. Salvali adesso: ogni codice ti fa accedere una volta se perdi la tua app di autenticazione, e non potrai vederli di nuovo.",
    copy: "Copia",
    copied: "Copiato",
    done: "Fatto",
    copyFailed: "Il browser ha rifiutato la copia. Seleziona i codici qui sopra e copiali a mano.",
  },

  stepUp: {
    "totp-required": {
      title: "Configura la verifica in due passaggi",
      prompt: "L'azione che hai avviato la richiede. Configurala qui e l'azione prosegue; la pagina sullo sfondo resta com'era.",
    },
    "reauth-required": {
      title: "Conferma che sei tu",
      prompt:
        "L'azione che hai avviato richiede di nuovo il tuo codice di verifica. Prosegue appena confermi; la pagina sullo sfondo resta com'era.",
    },
  },
};
