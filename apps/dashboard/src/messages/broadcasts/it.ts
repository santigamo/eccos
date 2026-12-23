import { formatNumber, plural } from "../../i18n/format";
import type { BroadcastsCopy } from "./en";

const n = (value: number) => formatNumber("it", value);

export const it: BroadcastsCopy = {
  locale: "it",
  title: "Invii di massa",
  detailTitle: "Invio di massa",
  kicker: "Invii",
  guide: "Guida agli invii di massa",
  newBroadcast: "Nuovo invio di massa",
  back: "← Invii di massa",

  states: {
    sending: "in invio",
    completed: "completato",
    cancelled: "annullato",
    halted: "interrotto",
    paused: "in pausa",
    queued: "in coda",
    sent: "inviato",
    failed: "fallito",
    unknown: "sconosciuto",
    unknownOutcome: "esito sconosciuto",
  },
  waiting: (count: number) => `${n(count)} in attesa`,
  block: {
    paused: "Gli invii sono in pausa per questo spazio di lavoro, quindi non si può avviare un invio di massa.",
    setup: "Gli invii di massa partono dalla console quando questo spazio di lavoro ha un abbonamento.",
  },

  list: {
    columns: {
      broadcast: "Invio di massa",
      created: "Creato",
      state: "Stato",
      recipients: "Destinatari",
      sent: "Inviati",
      delivered: "Consegnati",
      read: "Letti",
      failed: "Falliti",
      phone: "Telefono",
    },
    unknownCount: (count: number) => `${n(count)} sconosciuti`,
    intro: "Un modello approvato per un massimo di 10.000 persone. Eccos scandisce gli invii e qui riporta ogni destinatario.",
    noMore: { label: "NESSUN ALTRO INVIO DI MASSA", description: "Non ci sono invii di massa più vecchi.", back: "Torna ai più recenti" },
    firstRun: {
      label: "Ancora nessun invio di massa",
      title: "Invia un modello a tutta la tua lista",
      lede: "Porta una lista fino a 10.000 persone e Eccos manda a ciascuna il suo messaggio: un'offerta, un ordine pronto, un cambio di orario.",
      doorSentence: "Il tuo sistema invia il modello e la lista in una sola richiesta.",
      hint: "Incolla una lista o carica un CSV. Ti serve un modello approvato da Meta.",
      fullRequest: "La richiesta completa · un destinatario mostrato",
      footnote:
        "Un invio di massa parte appena Eccos accetta la richiesta. Puoi annullarlo da qui mentre è in corso; i messaggi già inviati non si possono ritirare.",
    },
    example: {
      listTitle: "La tua lista",
      listNote: "Il tuo sistema invia la lista in una sola richiesta.",
      headers: ["telefono", "nome", "ritiro"],
      rows: [
        ["+34 600 111 222", "Ana", "venerdì"],
        ["+34 600 333 444", "Luis", "sabato"],
      ],
      more: (count: number) => `… altre ${n(count)} righe`,
      messageTitle: "Un messaggio per riga",
      messageNote: "Ogni persona riceve il modello con i suoi dati.",
      business: "La tua attività",
      body: "Ciao {{1}}, il tuo ordine è pronto. Puoi ritirarlo {{2}}.",
      values: { 1: "Ana", 2: "venerdì" },
      reportTitle: "Il resoconto",
      reportNote: "Chi l'ha ricevuto, chi l'ha letto e a chi è fallito, con il motivo.",
      report: [
        ["Destinatari", n(2431)],
        ["Inviati", n(1170)],
        ["Consegnati", n(1102)],
      ],
      reportRead: `${n(640)} letti · ${n(1241)} in coda ·`,
      reportFailed: `${n(20)} falliti`,
    },
  },

  detail: {
    cancel: "Annulla invio di massa",
    filterLabel: "Filtra i destinatari per stato",
    allRecipients: "tutti i destinatari",
    columns: { seq: "N.", to: "A", state: "Stato", attempts: "Tentativi", message: "Messaggio", error: "Errore" },
    recipients: "Destinatari",
    first: "Primi",
    noMatches: { label: "NESSUNA CORRISPONDENZA", description: "Nessun destinatario corrisponde a questa vista.", clear: "Rimuovi il filtro" },
    noRecipients: { label: "NESSUN DESTINATARIO", description: "Questo invio di massa non ha destinatari." },
    notFound: {
      label: "INVIO DI MASSA NON TROVATO",
      description: "Potrebbe appartenere a un altro spazio di lavoro, o essere stato rimosso dal periodo di conservazione dei contenuti.",
      back: "Torna agli invii di massa",
    },
    stopped: (reason: string | null) => `Interrotto: ${reason ?? "il gateway ha interrotto questo invio di massa"}`,
    pausedNote: (queued: number) =>
      `Gli invii sono in pausa per questo spazio di lavoro. I ${n(queued)} destinatari in coda aspettano; non si perde nulla. L'invio di massa riprende da solo quando l'abbonamento è attivo.`,
    totals: "Totali dell'invio di massa",
    countsAria: "destinatari per stato",
    recipientsKicker: "Destinatari",
    noDuplicates: "nessun duplicato",
    duplicatesSkipped: (count: number) =>
      `${n(count)} ${plural("it", count, { one: "duplicato saltato", other: "duplicati saltati" })}`,
    sentKicker: "Inviati",
    sentCaption: "Eccos → Meta accettato",
    deliveredKicker: "Consegnati",
    deliveredCaption: (read: number, failed: number) => `${n(read)} letti · ${n(failed)} falliti dopo l'invio`,
    created: "Creato",
    paced: (perMinute: number) => `a un ritmo fino a ${n(perMinute)} al minuto`,
    finished: "terminato",
    phone: "telefono",
    id: "id",
  },

  cancelDialog: {
    title: "Annullare questo invio di massa?",
    keep: "Continua l'invio",
    confirm: "Annulla invio di massa",
    busy: "Annullamento…",
    confirmCopy: (queued: number, sending: number, sent: number) =>
      `Ai ${n(queued)} destinatari in coda non verrà inviato nessun messaggio.${sending > 0 ? ` I ${n(sending)} in invio in questo momento potrebbero partire comunque.` : ""} I ${n(sent)} già inviati restano inviati. Un invio di massa annullato non si può riprendere.`,
    tooLate: "Troppo tardi per annullare",
    alreadyEnded: (state: string) => `È già terminato: ${state}.`,
  },

  compose: {
    title: "Nuovo invio di massa",
    reviewTitle: "Rivedi l'invio di massa",
    back: "Invii di massa",
    edit: "Modifica",
    broadcastsLink: "Invii di massa ↗",
    preview: "Anteprima",
    business: "La tua attività",
    messageTitle: "Messaggio",
    messageNote: "Un modello approvato, inviato a tutti quelli della lista.",
    recipientsTitle: "Destinatari",
    recipientsNote: (max: number) => `Una riga per persona. Fino a ${n(max)} righe.`,
    nothingSent: "Non viene inviato nulla finché non confermi al passo successivo.",
    cancel: "Annulla",
    review: "Rivedi l'invio di massa",
    templatesUnreadable: "Eccos non è riuscito a leggere i tuoi modelli da Meta. Ricarica la pagina per riprovare.",
    discard: {
      title: "Scartare questo invio di massa?",
      submitting: "Questo invio di massa si sta ancora avviando. Uscendo ora perdi la risposta di Eccos; potrebbe già essere in corso.",
      idle: "Non è stato inviato nulla. La lista non viene salvata da nessuna parte.",
    },
    started: (count: number) => `Invio di massa avviato · ${n(count)} ${plural("it", count, { one: "destinatario", other: "destinatari" })}`,
    noTemplates: "Un invio di massa richiede un modello approvato da Meta. Non ne hai ancora nessuno.",
    newTemplate: "Nuovo modello",
    template: "Modello",
    chooseTemplate: "Scegli un modello",
    notAvailable: "Non disponibili qui",
    openTemplate: "Apri il modello ↗",
    onlyApproved: "Sono elencati solo i modelli approvati da Meta.",
    others: (count: number) => ` ${count === 1 ? "Un altro è" : `Altri ${count} sono`} in revisione o rifiutati.`,
    quality: (quality: string) =>
      `Meta valuta la qualità di questo modello come ${quality}. Inviarlo a una lista può farlo mettere in pausa, e questo ferma l'invio di massa.`,
    from: "Da",
    name: "Nome",
    namePlaceholder: "Ritiri del venerdì",
    nameNote: "Facoltativo. Lo vede solo il tuo team.",
    header: {
      image: {
        label: "intestazione immagine",
        aria: "link dell'intestazione immagine",
        note: "Un link pubblico all'immagine. Meta la scarica quando invia ogni messaggio. Tutti ricevono la stessa.",
      },
      video: {
        label: "intestazione video",
        aria: "link dell'intestazione video",
        note: "Un link pubblico al video. Meta lo scarica quando invia ogni messaggio. Tutti ricevono lo stesso.",
      },
      document: {
        label: "intestazione documento",
        aria: "link dell'intestazione documento",
        note: "Un link pubblico al documento. Meta lo scarica quando invia ogni messaggio. Tutti ricevono lo stesso.",
      },
    },
    note: {
      noSender: "Questo account WhatsApp Business non ha ancora un numero di telefono da cui inviare.",
      chooseTemplateAndList: "Scegli un modello e aggiungi la tua lista.",
      chooseTemplate: "Scegli un modello per continuare.",
      addList: "Aggiungi la tua lista per continuare.",
      tooManyRows: (rows: number, max: number) =>
        `Questa lista ha ${n(rows)} righe. Un invio di massa ne ammette fino a ${n(max)}: dividila in due.`,
      choosePhoneColumn: "Scegli la colonna che contiene i numeri di telefono.",
      chooseColumn: (label: string) => `Scegli una colonna per ${label}.`,
      addHeaderLink: {
        image: "Aggiungi il link dell'immagine per l'intestazione.",
        video: "Aggiungi il link del video per l'intestazione.",
        document: "Aggiungi il link del documento per l'intestazione.",
      },
      nothingSendable: "Nessuna riga di questa lista si può inviare. Controlla la colonna del telefono.",
      tooLarge: "Questa lista è troppo grande per essere inviata come un solo invio di massa. Dividila in due.",
      willSend: (sendable: number, total: number, time: string) =>
        `Verranno inviate ${n(sendable)} righe su ${n(total)}, in circa ${time}.`,
      tick: "Spunta la casella del consenso per inviare.",
    },
    minutes: (minutes: number) => `${minutes} min`,
    hoursMinutes: (hours: number, minutes: number) => `${hours} h${minutes ? ` ${minutes} min` : ""}`,
    actions: {
      send: (count: number) => `Invia a ${n(count)} ${plural("it", count, { one: "destinatario", other: "destinatari" })}`,
      starting: "Avvio…",
      test: "Invia prima una prova",
    },
    rowNoun: "Riga",
    recipientNoun: "Destinatario",
    previewOf: (noun: string, index: number, total: number) => `Anteprima · ${noun} ${n(index)} di ${n(total)}`,
    previewBare: "Anteprima",
    step: {
      Row: { previous: "Riga precedente", next: "Riga successiva" },
      Recipient: { previous: "Destinatario precedente", next: "Destinatario successivo" },
    },
    to: "A",
  },

  failure: {
    nothingSent: "Non è stato inviato nulla.",
    invalidRecipients: (refused: number, capped: boolean) =>
      `Eccos ha rifiutato ${capped ? "almeno 100" : n(refused)} righe di questa lista. Non è stato inviato nulla.`,
    invalidRequest: "Non è stato possibile creare l'invio di massa. Non è stato inviato nulla.",
    accountSuspended: "Eccos ha sospeso questo spazio di lavoro. Non è stato inviato nulla.",
    wabaSuspended: "Eccos ha sospeso questo account WhatsApp Business. Non è stato inviato nulla.",
    bulkPaused: (reason: string | null) =>
      reason === "meta_368"
        ? "Meta ha bloccato temporaneamente questo account per una violazione delle sue regole, quindi le trasmissioni sono in pausa finché il supporto di Eccos non la toglie. Non è stato inviato nulla."
        : "Meta valuta di bassa qualità uno dei numeri di questo account, quindi le trasmissioni sono in pausa finché non migliora. I messaggi a una sola persona partono comunque. Non è stato inviato nulla.",
    relayOnly: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi non può fare invii di massa. Non è stato inviato nulla.",
    subscriptionRequired: "Gli invii sono in pausa per questo spazio di lavoro. Non è stato inviato nulla.",
    setupWindow: "Gli invii di massa partono dalla console quando questo spazio di lavoro ha un abbonamento. Non è stato inviato nulla.",
    noPhone: (sender: string) => `${sender} non è più collegato a questo account. Non è stato inviato nulla.`,
    tooManyRunning: (max: number) =>
      `Ci sono già ${n(max)} invii di massa in corso su questo account WhatsApp Business. Aspetta che ne finisca uno, oppure annullane uno. La tua lista è ancora qui.`,
    tooLarge: "Questa lista è troppo grande per essere inviata come un solo invio di massa. Dividila in due.",
    templateNotApproved: (template: string, status: string | null) =>
      `${template} non è più approvato: Meta ora lo indica come ${status ?? "non approvato"}. Non è stato inviato nulla.`,
    templateNotFound: (template: string) => `${template} non esiste più su Meta. Non è stato inviato nulla.`,
    templateUnsupported: (template: string) => `${template} ha parti che la console non può inviare. Non è stato inviato nulla.`,
    parameterMismatch: "Le variabili di questo modello sono cambiate da quando hai aperto la pagina. Non è stato inviato nulla.",
    keyReused:
      "Questa revisione è già stata usata per un altro invio di massa. Controlla in Invii di massa, poi modifica la lista per avviarne uno nuovo.",
    templatesUnreachable: "Eccos non è riuscito a controllare il modello con Meta. Non è stato inviato nulla.",
    earlierAttempt: "Un tentativo precedente potrebbe essere partito. Controlla in Invii di massa prima di inviare di nuovo.",
    noAnswer: "Nessuna risposta da Eccos. Puoi riprovare senza rischi: non avvierà un secondo invio di massa.",
    actions: {
      edit: "Torna a modificare",
      retry: "Riprova",
      reload: "Ricarica il modello",
      numbers: "Apri Numeri",
      broadcasts: "Vedi gli invii di massa ↗",
      template: "Apri il modello ↗",
    },
  },

  review: {
    summary: "Riepilogo dell'invio di massa",
    recipients: "Destinatari",
    ofRows: (total: number) => `delle ${n(total)} righe della tua lista`,
    skipped: "Saltate",
    everyRow: "tutte le righe verranno inviate",
    reasons: {
      duplicate: (count: number) => `${n(count)} ${plural("it", count, { one: "duplicata", other: "duplicate" })}`,
      invalid: (count: number) => `${n(count)} ${plural("it", count, { one: "numero non valido", other: "numeri non validi" })}`,
      missing: (count: number) => `${n(count)} ${plural("it", count, { one: "valore mancante", other: "valori mancanti" })}`,
      too_long: (count: number) => `${n(count)} ${plural("it", count, { one: "valore troppo lungo", other: "valori troppo lunghi" })}`,
    },
    downloadCsv: "Scarica il CSV",
    estimated: "Tempo stimato",
    pace: (perMinute: number, doneAt: string) =>
      `a ${n(perMinute)} al minuto · finirà verso le ${doneAt}, più tardi se Meta rallenta`,
    whatWillBeSent: "Cosa verrà inviato",
    rows: { name: "Nome", template: "Modello", from: "Da", starts: "Partenza", values: "Valori", limit: "Limite di Meta", cost: "Costo" },
    asSoon: "Appena confermi",
    cannotRecall: "I messaggi inviati non si possono ritirare. Puoi annullare il resto mentre è in corso.",
    tooManyRunning: (running: number) =>
      `Ci sono già ${n(running)} invii di massa in corso su questo account WhatsApp Business, il massimo contemporaneamente: questo verrà rifiutato finché uno non termina.`,
    cleaned: (count: number) =>
      `${n(count)} ${plural("it", count, { one: "cella contiene", other: "celle contengono" })} a capo, tabulazioni o lunghe serie di spazi, che Meta rifiuta: vengono inviati come un solo spazio.`,
    limit: "Meta limita a quante persone un'azienda può scrivere in 24 ore. Oltre il limite rifiuta il resto, e qui compare come fallito.",
    limitLink: "Controlla il tuo limite in WhatsApp Manager",
    cost: "Eccos non addebita nulla per messaggio. Meta fattura ogni messaggio consegnato al tuo account WhatsApp Business.",
    costLink: "Prezzi di Meta",
    consent: {
      title: "Consenso",
      note: "Richiesto perché questo è un modello di marketing.",
      policy:
        "Meta consente messaggi di marketing solo a chi ha accettato di riceverli. Blocchi e segnalazioni abbassano la valutazione di qualità di questo numero e possono mettere in pausa il modello.",
      optOut: "Eccos non tiene una lista di chi si è cancellato: prima di inviare, togli chiunque ti abbia chiesto di smettere.",
      label: "Tutte le persone di questa lista hanno accettato di ricevere nostri messaggi WhatsApp.",
    },
  },

  input: {
    paste: "Incolla righe da Excel o Google Fogli, oppure scrivi un numero di telefono per riga.",
    placeholder: "+34 600 111 222\tAna\tvenerdì\n+34 600 333 444\tLuis\tsabato",
    chooseFile: "Scegli un file CSV",
    orDrop: "o trascinalo sul riquadro.",
    useRows: "Usa queste righe",
    example: "Scarica un file di esempio per questo modello",
    staysHere: "La tua lista resta in questa scheda del browser finché non la invii.",
    refusals: {
      spreadsheet:
        "Questo è un foglio di calcolo e la console non può leggerlo. Copia le celle e incollale qui, oppure esporta il foglio come CSV.",
      tooLarge: (megabytes: number) =>
        `Questo file pesa ${megabytes} MB. Una lista di 10.000 righe di solito sta sotto 1 MB. Controlla che sia il file giusto.`,
      tooManyRows: (rows: number, max: number) =>
        `Questa lista ha ${n(rows)} righe. Un invio di massa ne ammette fino a ${n(max)}. Dividila in due file e invia due invii di massa.`,
      unclosedQuote: (line: number) =>
        `Una virgoletta aperta alla riga ${n(line)} non si chiude entro la fine della riga, quindi le righe si fonderebbero e una persona potrebbe ricevere i dati di un'altra. Correggi quella riga e riprova.`,
      empty: "La console non è riuscita a leggere nessuna riga.",
    },
  },

  mapping: {
    pastedList: "Lista incollata",
    rowsColumns: (rows: number, columns: number) =>
      `${n(rows)} ${plural("it", rows, { one: "riga", other: "righe" })} · ${n(columns)} ${plural("it", columns, { one: "colonna", other: "colonne" })}`,
    header: "La prima riga è un'intestazione",
    replace: "Sostituisci",
    headings: ["Cosa serve al modello", "Colonna della tua lista", "La riga 1 dice"],
    phoneNumber: "Numero di telefono",
    columnFor: (label: string) => `Colonna per ${label}`,
    empty: "(vuota)",
    chooseColumn: "Scegli una colonna",
    sameText: "Lo stesso testo per tutti",
    example: (value: string) => `es. ${value}`,
    textFor: (label: string) => `Testo per ${label}`,
    noCode: (count: number) => `${n(count)} ${plural("it", count, { one: "numero non ha", other: "numeri non hanno" })} il prefisso internazionale`,
    takes: (count: number, country: string) =>
      `${n(count)} ${plural("it", count, { one: "prende", other: "prendono" })} il prefisso di ${country}; gli altri non sono numeri ${country} validi e vengono saltati. Un prefisso sbagliato scrive a un estraneo all'estero.`,
    chooseCountry: "Scegli il loro paese, altrimenti vengono saltati. Un prefisso sbagliato scrive a un estraneo all'estero.",
    add: "Aggiungi",
    countryCode: "Prefisso internazionale",
    choose: "Scegli",
    decimals: (count: number) =>
      `${n(count)} ${plural("it", count, { one: "numero finisce", other: "numeri finiscono" })} con .00, che un foglio di calcolo aggiunge a una colonna numerica: letti senza. La prossima volta formatta la colonna come testo.`,
    emptyRows: (count: number) => `${n(count)} ${plural("it", count, { one: "riga non ha", other: "righe non hanno" })}`,
    emptyNote: "Meta rifiuta un messaggio con un valore vuoto.",
    textForEmpty: (label: string) => `Testo per ${label} vuoto`,
    textPlaceholder: "Testo",
    whenEmpty: (label: string) => `Quando ${label} è vuoto`,
    useText: "Usa questo testo",
    skipRow: "Salta la riga",
  },

  table: {
    all: "Tutte",
    willSend: "Verranno inviate",
    skipped: "Saltate",
    rowsByState: "Righe per stato",
    fifth: "Più di un quinto di questa lista non verrà inviato. Controlla la colonna del telefono e il prefisso internazionale.",
    downloadSkipped: (count: number) =>
      `Scarica ${plural("it", count, { one: "la riga saltata", other: `le ${n(count)} righe saltate` })} (CSV)`,
    row: "Riga",
    to: "A",
    check: "Controllo",
    empty: "vuoto",
    inPreview: "Nell'anteprima",
    noRows: "Nessuna riga in questa vista.",
    range: (from: number, to: number, total: number) => `Righe ${n(from)}–${n(to)} di ${n(total)}. Clicca su una riga per vederne il messaggio.`,
    previous: "Righe precedenti",
    next: "Righe successive",
    previewRow: (row: number) => `Anteprima della riga ${row}`,
    tags: {
      duplicate: "duplicata",
      invalid: "numero non valido",
      missing: "valore mancante",
      too_long: "troppo lungo",
    },
  },

  row: {
    missing: (label: string) => `nessun valore per ${label}`,
    tooLongValue: "un valore supera i 1.024 caratteri",
    tooBig: "i suoi valori insieme superano gli 8 KB",
    duplicate: (row: number) => `stesso numero della riga ${row}`,
  },
  csv: { column: (index: number) => `colonna ${index}`, reason: "motivo", missingValue: "valore mancante" },

  phone: {
    problems: {
      excel: "Excel l'ha riscritto",
      letters: "lettere nel numero",
      too_short: "troppo corto",
      too_long: "troppo lungo",
      invalid: "numero non valido",
      no_phone: "nessun numero di telefono",
      no_code: "nessun prefisso internazionale",
      ambiguous: "nessun prefisso internazionale",
    },
    excel: (raw: string) => `Excel ha trasformato questo numero in ${raw}. Formatta la colonna come testo ed esporta di nuovo.`,
    noPhone: "Nessun numero di telefono",
    notValidFor: (where: string) => `Non è un numero valido: ${where}`,
    notAPhone: "Non è un numero di telefono",
    ambiguous: "Nessun prefisso internazionale, e potrebbe essere anche un numero di un altro paese. Scrivilo con il suo prefisso +.",
    noCodeCountry: (country: string) => `Nessun prefisso internazionale, e non è un numero valido: ${country}`,
    noCodeNone: "Nessun prefisso internazionale, e nessun paese scelto per i numeri senza prefisso",
  },

  buttonLink: (index: number) => `Link del pulsante ${index}`,
};
