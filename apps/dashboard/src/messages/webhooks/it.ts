import type { ReactNode } from "react";
import { formatNumber, plural } from "../../i18n/format";
import type { WebhooksCopy } from "./en";


export const it: WebhooksCopy = {
  page: { title: "Webhook", kicker: "Integrazione" },

  tag: { forwarding: "inoltro attivo", paused: "in pausa", noTarget: "nessuna destinazione" },

  oneTarget: "Una destinazione per lo spazio di lavoro · Tutti i numeri inoltrano qui, tranne quelli con una propria",

  facts: {
    label: "L'inoltro in sintesi",
    lastForward: "Ultimo inoltro",
    newest: "riga di consegna più recente",
    nothing: "ancora nulla di inoltrato",
    moment: { queued: "in coda", finished: "terminato" },
    attemptWord: (n: number) => plural("it", n, { one: "tentativo", other: "tentativi" }),
    took: " · ha impiegato ",
    attemptsKicker: "Tentativi",
    attemptsCaption: "tentativi di inoltro",
    attemptsAria: (n: number) => `${n} tentativi di inoltro delle consegne`,
    deliveries: "consegne",
    noDeliveries: "Nessuna consegna finché il numero non è attivo.",
    responseTime: "Tempo di risposta",
    typical: "risposta tipica (p50)",
    notTimed: "nessuna risposta ancora misurata",
    p95: "p95",
    deliveryWord: (n: number) => plural("it", n, { one: "consegna", other: "consegne" }),
    signing: "Firma",
    secretSet: "segreto impostato",
    noSecret: "nessun segreto",
    signed: "ogni consegna è firmata",
    unsigned: "le consegne partono senza firma",
  },

  notices: {
    failedAttempts: (failures: number | null) =>
      failures === null || failures <= 0 ? "ripetuti tentativi falliti" : `${plural("it", failures, { one: `${failures} tentativo fallito`, other: `${failures} tentativi falliti` })}`,
    waiting: (deadline: string) => `Gli eventi in coda restano in attesa; ognuno viene eliminato ${deadline}.`,
    retentionDays: (days: number) => `${days} giorni dopo il suo arrivo`,
    retentionEnds: "quando finisce la sua finestra di conservazione",
    paused: (until: ReactNode, failed: string, waiting: string): ReactNode[] => [
      "Inoltro in pausa fino a ",
      until,
      ` dopo ${failed}. Poi una consegna mette alla prova il tuo server e l'inoltro riprende se risponde. ${waiting}`,
    ],
    testing: (failed: string, waiting: string) =>
      `Inoltro in pausa dopo ${failed}. La pausa è finita: la prossima consegna mette alla prova il tuo server e l'inoltro riprende se risponde. ${waiting}`,
    slow: (duration: string) =>
      `Il tuo server impiega ${duration} a rispondere alle consegne più lente (p95), oltre i 2 s entro cui dovrebbe stare. Rispondi 2xx appena il lotto è salvato ed elaboralo dopo.`,
    guide: "Leggi la guida ai webhook",
  },

  fromMeta: {
    title: "Da Meta",
    description: "Dove Meta consegna gli eventi di questo account. Eccos verifica ogni evento con il segreto dell'app prima di metterlo in coda.",
    callbackUrl: "URL di ricezione",
    connectedAt: "Collegato il",
  },

  reference: {
    title: "Riferimento dell'inoltro",
    description: "Cosa invia Eccos al tuo server e cosa fa quando il tuo server non risponde.",
    request: "Richiesta",
    body: "Corpo",
    firstEvent: "il tipo del primo evento",
    firstEventNote: "Un lotto può contenerne diversi; l'intestazione nomina il primo.",
    signatureValue: "sha256=<HMAC-SHA256 esadecimale del corpo grezzo>",
    signatureNote: "Inviata solo se è impostato un segreto di firma.",
    idempotencyValue: "la chiave del lotto, la stessa a ogni tentativo",
    accepted: "Accettato",
    acceptedValue: "qualsiasi 2xx",
    acceptedNote: "Qualsiasi altra risposta viene ritentata, così come un tempo di attesa scaduto.",
    answerTime: "Tempo di risposta",
    answerValue: "meno di 2 s",
    answerNote: "Rispondi 2xx appena il lotto è salvato, poi elaboralo. Una risposta lenta trattiene i lotti che seguono.",
    retries: "Tentativi",
    retriesValue: "6 tentativi · da 5 s a 1 h, ×5 ogni volta, ±10% di variazione",
    timeout: "Tempo di attesa",
    timeoutValue: "5 s per tentativo",
    pauses: "Pause",
    pausesValue: "dopo 5 errori di fila · da 30 s fino a 10 min",
    pausesNote:
      "Contano i tempi di attesa scaduti, errori di connessione, 5xx e 429. Gli eventi restano in coda; l'inoltro riprende quando una consegna di prova ottiene risposta.",
    redirects: "Reindirizzamenti",
    redirectsValue: "rifiutati",
    redirectsNote: "Un 3xx fa fallire il tentativo; punta la destinazione all'URL finale.",
  },

  target: {
    title: "Destinazione dell'inoltro",
    noTarget: "Nessuna destinazione di inoltro",
    noTargetBody: (retention: string) =>
      `L'URL sul tuo server a cui Eccos invia ogni messaggio e stato appena arriva. Ti serve solo se il tuo sistema deve riceverli; Conversazioni funziona anche senza. Finché non ne imposti una, gli eventi restano trattenuti: salvando una destinazione viene inviato tutto ciò che è trattenuto, e ogni evento viene eliminato ${retention}.`,
    noTargetBodyRelay: (retention: string) =>
      `L'URL sul tuo server a cui Eccos invia ogni messaggio e stato appena arriva. Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi senza una destinazione non restano da nessun'altra parte: gli eventi restano trattenuti, salvando una destinazione viene inviato tutto ciò che è trattenuto, e ogni evento viene eliminato ${retention}.`,
    url: "URL di inoltro",
    invalid: "Incolla l'indirizzo completo del tuo server, come https://example.com/webhook. Deve essere pubblico e iniziare con https://.",
    secret: "Segreto di firma",
    keepSecret: "lascia vuoto per mantenere il segreto salvato",
    noSecretSet: "nessun segreto impostato",
    generate: "Genera",
    hide: "Nascondi",
    show: "Mostra",
    writeOnly: "Sola scrittura · L'hai perso? Imposta un nuovo segreto qui e sul tuo server — le consegne vengono ritentate finché i due non coincidono",
    save: "Salva",
    saving: "Salvataggio…",
    remove: "Rimuovi destinazione",
    removing: "Rimozione…",
    cancel: "Annulla",
    saved: "Salvato. Destinazione di inoltro aggiornata.",
    removed: "Rimossa. Gli eventi aspettano una destinazione.",
    overrideTitle: "Destinazione propria di questo numero",
    overrideBody: "Gli eventi di questo account WhatsApp Business arrivano qui invece che alla destinazione dello spazio di lavoro.",
    useWorkspace: "Usa la destinazione dello spazio di lavoro",
    confirmUseWorkspace: "Rimuovere la destinazione propria di questo numero e il suo segreto? I suoi eventi andranno alla destinazione dello spazio di lavoro, e resteranno in coda finché non ce n'è una.",
    overrideRemoved: "Rimossa. Questo numero inoltra alla destinazione dello spazio di lavoro.",
    confirmRemove:
      "Rimuovere la destinazione di inoltro dello spazio di lavoro? I numeri senza una destinazione propria non inoltrano più nulla, e i loro eventi restano in coda invece di fallire verso una destinazione che non c'è più. Il segreto di firma viene conservato.",
  },

  besides: {
    heading: "Oltre ai messaggi, invia",
    notices: {
      title: "Avvisi su modelli e numeri",
      detail: "Un modello rifiutato, un numero scollegato…",
      platform: "Sempre attivi per una piattaforma.",
    },
    history: {
      title: "Cronologia importata",
      detail: "Le chat passate che WhatsApp condivide quando colleghi un numero dell'app Business.",
      undelivered: (n) =>
        plural("it", n, { one: `${formatNumber("it", n)} messaggio di questo numero non è arrivato.`, other: `${formatNumber("it", n)} messaggi di questo numero non sono arrivati.` }),
      retry: "Invia di nuovo",
    },
    readOnly: "Solo proprietari e admin possono cambiarlo.",
    failed: "Al momento non è possibile salvare la modifica. Riprova.",
    guide: "Scopri cosa arriva",
  },

  returnOrigin: {
    title: "Origine di ritorno",
    body: "Dove tornano i tuoi clienti dopo aver collegato WhatsApp con una sessione di collegamento. Un'origine https, senza percorso: ogni returnUrl che invii deve trovarsi lì.",
    notSet: "Nessuna origine di ritorno · Le sessioni di collegamento sono rifiutate finché non ne imposti una",
    label: "Origine",
    invalid: "Usa https://host o https://host:porta, senza percorso.",
    save: "Salva origine",
    saved: "Salvato. Le sessioni di collegamento tornano a questa origine.",
    remove: "Rimuovi origine",
    confirmRemove: "Rimuovere l'origine di ritorno? Le nuove sessioni di collegamento sono rifiutate finché non ne imposti una, e i clienti delle sessioni già aperte restano sulla pagina di Eccos.",
    removed: "Rimossa. Le sessioni di collegamento sono rifiutate finché non imposti un'origine.",
  },

  resubscribe: {
    description: "Rifà la verifica di iscrizione al webhook di Meta per questa app. Usalo dopo aver cambiato l'URL di ricezione, o se Meta ha disattivato l'iscrizione.",
    action: "Iscrivi di nuovo",
    running: "Nuova iscrizione in corso…",
    done: "Iscritto di nuovo. Meta ha accettato l'iscrizione al webhook.",
  },
};
