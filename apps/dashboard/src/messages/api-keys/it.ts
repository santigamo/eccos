import type { ApiKeysCopy } from "./en";

export const it: ApiKeysCopy = {
  page: { title: "Chiavi API", kicker: "Integrazione" },

  adminOnly: {
    title: "Solo proprietari o admin",
    detail: "Un proprietario o admin di questo spazio di lavoro crea e revoca le sue chiavi API. Chiedine una a uno di loro.",
  },

  keys: {
    title: "Chiavi",
    description: "Le chiavi permettono al tuo server di inviare messaggi ed esportare dati tramite l'API di Eccos per conto di questo spazio di lavoro.",
    label: "Etichetta",
    placeholder: "es. server di produzione",
    create: "Crea chiave",
    creating: "Creazione…",
  },

  send: {
    title: "Invia un messaggio",
    description:
      "Il tuo server invia con una chiave nell'intestazione Authorization. L'esempio usa l'account WhatsApp di questo spazio di lavoro e una nuova chiave non appena ne crei una.",
    guide: "Leggi la guida all'API",
  },

  issued: {
    title: "Nuova chiave",
    warning:
      "Copiala adesso. Non vedrai più questa chiave: Eccos ne conserva solo l'hash. L'esempio di invio qui sotto la include finché non premi Fatto.",
    done: "Fatto",
  },

  table: {
    empty: "Ancora nessuna chiave",
    emptyBody: "Le chiavi che crei compaiono qui. Il tuo server ne ha bisogno per inviare tramite l'API; Conversazioni in questa console funziona anche senza.",
    key: "Chiave",
    created: "Creata",
    actions: "Azioni",
    unlabelled: "Senza etichetta",
    revoke: "Revoca",
    revoked: "Revocata",
  },

  revoke: {
    title: "Revocare questa chiave?",
    body: "Le richieste che la usano verranno rifiutate da ora in poi. Non si può annullare.",
    alreadyRevoked: "Questa chiave è già stata revocata. Ricarica la pagina per vedere il suo stato.",
    cancel: "Annulla",
    confirm: "Revoca chiave",
    revoking: "Revoca in corso…",
  },

  copy: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
};
