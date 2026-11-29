import { plural } from "../../i18n/format";
import type { SettingsCopy } from "./en";

export const it: SettingsCopy = {
  page: { title: "Impostazioni", kicker: "Configurazione" },

  adminOnly: {
    title: "Gestito da un proprietario o admin",
    detail: (billing: boolean) =>
      `Un proprietario o admin di questo spazio di lavoro gestisce ${billing ? "la fatturazione e la cronologia delle conversazioni" : "la cronologia delle conversazioni"}.`,
  },

  workspace: {
    title: "Spazio di lavoro",
    description: "I tuoi numeri, le chiavi e i log appartengono a questo spazio di lavoro. L'assistenza ti chiederà il suo ID account.",
    name: "Nome",
    rename: "Rinomina",
    save: "Salva",
    saving: "Salvataggio…",
    cancel: "Annulla",
    accountId: "ID account",
    yourRole: "Il tuo ruolo",
    renameRetry: "Al momento non è stato possibile rinominare lo spazio di lavoro. Riprova.",
    copy: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
  },

  retention: {
    title: "Cronologia delle conversazioni",
    description:
      "Per quanto tempo Eccos conserva conversazioni e contatti. Il breve buffer usato per l'inoltro è separato e non viene toccato.",
    label: "Conserva le conversazioni",
    forever: "Conserva per sempre",
    afterDays: (days: number) => `Elimina dopo ${plural("it", days, { one: `${days} giorno`, other: `${days} giorni` })}`,
    olderDeleted: "Le conversazioni e i contatti più vecchi vengono eliminati per ogni numero di questo spazio di lavoro.",
    save: "Salva",
    saving: "Salvataggio…",
  },

  twoFactor: {
    title: "Verifica in due passaggi",
    description:
      "Un codice da un'app di autenticazione all'accesso. Servono per collegare numeri, chiavi API, membri e impostazioni dei webhook.",
    on: "Attiva",
    onBody: "Gli accessi a questo account chiedono un codice dalla tua app di autenticazione.",
    emailCode: "Codice dalla tua email",
    emailHint: "Abbiamo inviato un codice al tuo indirizzo email. Vale una volta sola, per 10 minuti.",
    password: "La tua password",
    continue: "Continua",
    starting: "Avvio…",
    emailMe: "Inviami un codice via email",
    sending: "Invio in corso…",
    sendNew: "Invia un nuovo codice",
    invalidPassword: "Questa password non è corretta.",
    codeJustSent: "Un codice è stato inviato meno di un minuto fa. Controlla la posta, oppure aspetta e riprova.",
    codeRequired: "Quel codice non è corretto o è scaduto. Inviane uno nuovo.",
    couldNotSend: "Al momento non è stato possibile inviare il codice. Riprova.",
    couldNotStart: "Al momento non è stato possibile avviare la configurazione. Il tuo codice è ancora valido: riprova.",
    qr: "Codice QR per la tua app di autenticazione",
    scan: "Scansiona il codice con un'app di autenticazione, oppure inserisci questa chiave a mano.",
    backupTitle: "Codici di riserva",
    backupWarning:
      "La verifica in due passaggi è attiva. Salvali adesso: ogni codice ti fa accedere una volta se perdi la tua app di autenticazione, e non potrai rivederli.",
    copy: "Copia",
    copied: "Copiato",
    done: "Fatto",
    copyFailed: "Il browser ha rifiutato la copia. Seleziona i codici qui sopra e copiali a mano.",
    saveCodes: "Salva i tuoi codici di riserva",
    saveCodesBody: "La verifica in due passaggi è attiva. Quello che stavi facendo prosegue appena li hai salvati.",
  },

  stepUp: {
    "totp-required": {
      title: "Configura la verifica in due passaggi",
      prompt:
        "L'azione che hai avviato la richiede. Configurala qui e l'azione prosegue; la pagina sotto resta come l'hai lasciata.",
    },
    "reauth-required": {
      title: "Conferma che sei tu",
      prompt:
        "L'azione che hai avviato chiede di nuovo il tuo codice di verifica. Prosegue quando confermi; la pagina sotto resta come l'hai lasciata.",
    },
    unavailable: "Al momento non è stato possibile verificare il codice. Riprova.",
    locked: (minutes?: number) =>
      `Troppi codici errati. Aspetta ${minutes === undefined ? "qualche minuto" : plural("it", minutes, { one: `${minutes} minuto`, other: `${minutes} minuti` })}, poi riprova.`,
    signedOut: "Questa sessione non è più attiva. Ricarica la pagina e accedi.",
    used: "Quel codice è già stato usato. Aspetta che la tua app di autenticazione ne mostri uno nuovo.",
    notEnrolled: "La verifica in due passaggi non è ancora configurata su questo account. Completala nelle Impostazioni.",
    invalidCode: "Quel codice non corrisponde. Controllalo e riprova.",
  },
};
