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
    undelivered: "non consegnato",
  },

  counts: {
    empty: { messages: "Nessun messaggio registrato finora.", deliveries: "Nessun inoltro registrato finora." },
    by: { messages: "messaggi per stato", deliveries: "inoltri per stato" },
  },

  page: {
    title: "Stato",
    kicker: "Gateway",
    gatewayStatus: "Stato del gateway: ",
    traffic: "Il traffico in breve",
    events: {
      kicker: "Eventi",
      caption: "eventi ricevuti",
      aria: (count: number) => `${count} eventi ricevuti`,
      fromPeople: (count: number) => plural("it", count, { zero: "nessuno da persone", one: `${count} da una persona`, other: `${count} da persone` }),
    },
    messages: { kicker: "Messaggi", caption: "messaggi inviati", aria: (count: number) => `${count} messaggi inviati` },
    undelivered: {
      kicker: "Non consegnati · 24 h",
      caption: (sends: number) => plural("it", sends, { zero: "nessun invio", one: "su 1 invio", other: `su ${sends} invii` }),
      aria: (count: number, sends: number) =>
        `Non consegnati nelle ultime 24 ore: ${count} su ${sends} ${plural("it", sends, { one: "invio", other: "invii" })}`,
      otherReason: "Altro motivo",
      noNumber: "senza numero",
      byReason: "Non consegnati, per motivo",
      byNumber: "Non consegnati, per numero",
      ratio: (count: number, sends: number) => `${count} su ${sends}`,
    },
    forwards: { kicker: "Inoltri", caption: "lotti al tuo server", aria: (count: number) => `${count} lotti di inoltro` },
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
    batchFailed: (time: string) => `Il lotto di inoltro delle ${time} è fallito dopo tutti i tentativi. Controlla il tuo server, poi riprovalo.`,
    openQueue: "Apri la coda di inoltro",
    forwardingDelayed: "L'inoltro al tuo server è in ritardo e sta riprovando.",
    sendsFailing: (count: number) =>
      plural("it", count, {
        one: `${count} messaggio non è arrivato a Meta nell'ultima ora.`,
        other: `${count} messaggi non sono arrivati a Meta nell'ultima ora.`,
      }),
    openFailedMessages: "Apri i messaggi falliti",
    retryable: (count: number) =>
      plural("it", count, {
        one: `L'inoltro funziona; ${count} lotto precedente si può ancora riprovare.`,
        other: `L'inoltro funziona; ${count} lotti precedenti si possono ancora riprovare.`,
      }),
    setTarget: "Imposta una destinazione di inoltro",
    openNumbers: "Apri i numeri",
  },

  held: {
    count: (pending: number) =>
      plural("it", pending, {
        one: `${pending} evento attende una destinazione di inoltro.`,
        other: `${pending} eventi attendono una destinazione di inoltro.`,
      }),
    sentence: (pending: number, retentionDays: number | null | undefined) => {
      const deadline = retentionDays ? `${retentionDays} giorni dopo l'arrivo` : "alla fine del periodo di conservazione";
      return plural("it", pending, {
        one: `${pending} evento attende una destinazione di inoltro. Salvane una e viene inviato subito. Viene eliminato ${deadline}.`,
        other: `${pending} eventi attendono una destinazione di inoltro. Salvane una e vengono inviati subito. Ognuno viene eliminato ${deadline}.`,
      });
    },
    setTarget: "Imposta una destinazione di inoltro",
  },
};
