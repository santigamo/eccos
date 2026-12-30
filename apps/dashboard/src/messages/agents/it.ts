import type { AgentsCopy } from "./en";

export const it: AgentsCopy = {
  consent: {
    tab: "Collega un agente · Eccos",
    title: "Collega un agente",
    intro: "Un agente chiede di agire per tuo conto in uno spazio di lavoro. Non potrà mai fare più di quanto il tuo ruolo lì consenta.",
    agent: "Agente",
    returnsTo: "Torna a",
    workspace: "Spazio di lavoro",
    nameNote: "Il nome dell'agente l'ha scelto chi l'ha configurato. Consentilo solo se riconosci l'indirizzo a cui torna.",
    mayLabel: "Potrà",
    offline: "Resterà collegato finché non lo revochi in Impostazioni → Agenti collegati.",
    allow: "Consenti",
    deny: "Rifiuta",
    expired: "Questa richiesta è scaduta o ha già avuto risposta. Torna al tuo agente e collegalo di nuovo.",
    nothing: "Niente da approvare",
    chooseFirst: {
      title: "Scegli prima uno spazio di lavoro",
      body: "L'agente lavora in un solo spazio di lavoro. Sceglilo, poi torna a questo passaggio.",
      action: "Scegli uno spazio di lavoro",
    },
    scopes: {
      "eccos:view": {
        title: "Vedere lo spazio di lavoro",
        detail: "Stato, numeri, modelli e registri. Il contenuto dei messaggi e i numeri che legge possono arrivare al fornitore del modello dell'agente.",
      },
      "eccos:operate": {
        title: "Gestire le consegne",
        detail: "Riprovare le consegne, annullare invii di massa e invii programmati, e leggere la configurazione del webhook.",
      },
      "eccos:send": {
        title: "Inviare messaggi",
        detail: "Modelli di prova, testo, invii di massa e invii programmati. Sono messaggi veri a persone vere, e Meta li addebita.",
      },
      "eccos:configure": {
        title: "Configurare lo spazio di lavoro",
        detail: "Modelli, la nuova iscrizione di un numero ai webhook di Meta, il ricontrollo di un numero e le impostazioni del telefono.",
      },
      "eccos:administer": {
        title: "Amministrare lo spazio di lavoro",
        detail: "Il link di collegamento, le chiavi API (consegnate con un link monouso, l'agente non le vede mai), lo stato della fatturazione e il rilascio degli eventi trattenuti mentre l'inoltro era in pausa. Abbonamento e pagamento si gestiscono nella console.",
      },
    },
  },

  workspace: {
    tab: "Scegli uno spazio di lavoro · Eccos",
    title: "Scegli uno spazio di lavoro",
    intro: "L'agente lavorerà solo nello spazio di lavoro che scegli. Per usarne un altro, collegalo di nuovo.",
    yours: "I tuoi spazi di lavoro",
    retry: "Impossibile scegliere questo spazio di lavoro ora. Riprova.",
  },

  approve: {
    tab: "Approva azioni sensibili · Eccos",
    title: "Approva azioni sensibili",
    asked: (agent, tool, workspace) => `${agent} ha chiesto di eseguire ${tool} in ${workspace}.`,
    once: "Solo questa azione: l'agente può eseguirla una volta, esattamente come mostrata qui, nei prossimi 10 minuti.",
    scope:
      "Tutto per 24 ore: l'agente può creare e revocare chiavi API, creare il link di collegamento e avviare una sessione di collegamento, e risottoscrivere i webhook senza chiedere di nuovo. Puoi terminarlo prima nelle Impostazioni.",
    stepUp: "Confermerai con il codice della tua app di autenticazione.",
    submitOnce: "Approva solo questa azione",
    submit: "Approva tutto per 24 ore",
    pending: "Approvazione…",
    done: {
      title: "Approvato",
      once: (until) => `L'agente può eseguire questa azione una volta, fino al ${until}. Torna all'agente e chiedigli di riprovare.`,
      body: (until) => `L'agente può usare azioni sensibili fino al ${until}. Torna all'agente e chiedigli di riprovare.`,
    },
    gone: { title: "Niente da approvare", body: "Questa richiesta è scaduta, ha già avuto risposta o riguarda un altro account. Chiedi all'agente di riprovare." },
    forbidden: "Solo un proprietario o admin dello spazio di lavoro può approvarlo.",
    failed: "Impossibile approvare ora. Riprova.",
  },

  claim: {
    tab: "Ritira un segreto · Eccos",
    title: "Ritira un segreto",
    intro: "Un agente l'ha creato per te. Si può mostrare una sola volta, qui, e poi mai più.",
    reveal: "Mostra",
    pending: "Visualizzazione…",
    value: "Il tuo segreto",
    storeNow: "Conservalo ora. Non verrà mostrato di nuovo.",
    copy: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
    noToken: "Questo link è incompleto. Apri il link completo che ti ha dato l'agente.",
    gone: "Questo segreto è già stato ritirato o è scaduto. Se non l'hai ritirato tu, revocalo nella console e chiedi all'agente un nuovo segreto.",
    cancelled: "Un segreto più recente ha sostituito questo. Chiedi all'agente l'ultimo link.",
    writeFailed: "Non è cambiato nulla: il segreto precedente è ancora valido. Chiedi all'agente un nuovo link.",
    tooMany: "Troppi tentativi. Attendi qualche minuto, poi riprova.",
    failed: "Impossibile mostrare il segreto ora. Riprova.",
  },

  connected: {
    title: "Agenti collegati",
    description: "Gli agenti che hai collegato a questo spazio di lavoro. Ognuno agisce per tuo conto, entro i permessi che gli hai dato.",
    howTo: "Per collegarne uno, come Claude o ChatGPT, aggiungi l'URL del server MCP.",
    guide: "Come collegare un agente",
    server: "Server MCP",
    copy: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
    empty: "Non hai collegato nessun agente a questo spazio di lavoro.",
    connectedOn: (date) => `Collegato il ${date}`,
    elevatedUntil: (until) => `Azioni sensibili consentite fino al ${until}`,
    end: "Termina le azioni sensibili",
    revoke: "Revoca",
    revokeDialog: {
      title: "Revocare questo agente?",
      body: "La sua prossima richiesta viene rifiutata e non potrà più rinnovare l'accesso. Per usarlo di nuovo, collegalo di nuovo.",
      cancel: "Annulla",
      confirm: "Revoca",
      revoking: "Revoca in corso…",
    },
    failed: "Impossibile modificare questo agente ora. Riprova.",
  },
};
