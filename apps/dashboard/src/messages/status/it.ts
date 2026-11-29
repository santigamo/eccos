import { plural } from "../../i18n/format";
import type { StatusCopy } from "./en";

export const it: StatusCopy = {
  words: {
    healthy: "operativo",
    degraded: "degradato",
    unhealthy: "in errore",
    active: "attivo",
    delivered: "consegnato",
    sent: "inviato",
    read: "letto",
    completed: "completato",
    approved: "approvato",
    forwarding: "in inoltro",
    paused: "in pausa",
    forwarded: "inoltrato",
    held: "trattenuto",
    queued: "in coda",
    retrying: "nuovo tentativo",
    pending: "in attesa",
    "no target": "nessuna destinazione",
    unreachable: "non raggiungibile",
    failed: "non riuscito",
    disconnected: "scollegato",
    rejected: "rifiutato",
    "not created": "non creato",
    halted: "interrotto",
    unknown: "sconosciuto",
    "invalid number": "numero non valido",
    "missing value": "valore mancante",
    "too long": "troppo lungo",
    not_coexistence: "senza coesistenza",
  },

  counts: {
    empty: { messages: "Nessun messaggio registrato finora.", deliveries: "Nessun inoltro registrato finora." },
    emptyOther: (label: string) => `Nessun elemento registrato finora (${label}).`,
    by: { messages: "messaggi per stato", deliveries: "inoltri per stato" },
    byOther: (label: string) => `${label} per stato`,
  },

  page: {
    title: "Stato",
    kicker: "Gateway",
    gatewayStatus: "Stato del gateway: ",
    traffic: "Il traffico in breve",
    events: {
      kicker: "Eventi",
      caption: "callback ricevuti",
      aria: (count: number) => `${count} eventi ricevuti`,
      fromPeople: (count: number) => plural("it", count, { one: "1 da una persona", other: `${count} da persone` }),
    },
    messages: { kicker: "Messaggi", caption: "messaggi inviati", aria: (count: number) => `${count} messaggi inviati` },
    forwards: { kicker: "Inoltri", caption: "batch al tuo server", aria: (count: number) => `${count} batch di inoltro` },
    connection: {
      title: "Connessione",
      wabaId: "WABA ID",
      phoneNumberId: "ID del numero di telefono",
      displayPhone: "Telefono visualizzato",
      connectedAt: "Collegato il",
    },
    scope: {
      title: "Ambito",
      mode: "Modalità",
      accountScoped: "Per account",
      account: "Account",
      accountId: "ID account",
      selectedWaba: "WABA selezionato",
      registered: "WABA e telefoni registrati",
      selected: "selezionato",
      notLabelled: "senza etichetta",
    },
  },

  health: {
    generic: {
      degraded: "Il gateway funziona a capacità ridotta.",
      unhealthy: "L'inoltro al tuo server non sta funzionando.",
    },
    readiness: {
      send_blocked: "Meta sta rifiutando gli invii da questo numero.",
      disconnected: "Questo numero è scollegato da Eccos.",
    },
    circuitOpen: "L'inoltro al tuo server non sta funzionando; nuovo tentativo automatico.",
    checkWebhooks: "Controlla i webhook",
    batchFailed: (time: string) => `Il batch di inoltro delle ${time} UTC è fallito dopo tutti i tentativi. Controlla il tuo server, poi riprovalo.`,
    openQueue: "Apri la coda di inoltro",
    forwardingDelayed: "L'inoltro al tuo server è in ritardo e sta riprovando.",
    sendsFailing: (count: number) =>
      plural("it", count, {
        one: "1 messaggio non è arrivato a Meta nell'ultima ora.",
        other: `${count} messaggi non sono arrivati a Meta nell'ultima ora.`,
      }),
    openFailedMessages: "Apri i messaggi falliti",
    retryable: (count: number) =>
      plural("it", count, {
        one: "L'inoltro funziona; 1 batch precedente si può ancora riprovare.",
        other: `L'inoltro funziona; ${count} batch precedenti si possono ancora riprovare.`,
      }),
    setTarget: "Imposta una destinazione di inoltro",
    openNumbers: "Apri i numeri",
  },

  held: {
    count: (pending: number) =>
      plural("it", pending, {
        one: "1 evento attende una destinazione di inoltro.",
        other: `${pending} eventi attendono una destinazione di inoltro.`,
      }),
    sentence: (pending: number, retentionDays: number | null | undefined) => {
      const deadline = retentionDays ? `${retentionDays} giorni dopo l'arrivo` : "alla fine del periodo di conservazione";
      return plural("it", pending, {
        one: `1 evento attende una destinazione di inoltro. Salvane una e viene inviato subito. Viene eliminato ${deadline}.`,
        other: `${pending} eventi attendono una destinazione di inoltro. Salvane una e vengono inviati subito. Ognuno viene eliminato ${deadline}.`,
      });
    },
    setTarget: "Imposta una destinazione di inoltro",
  },
};
