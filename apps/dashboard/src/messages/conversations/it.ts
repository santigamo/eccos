import { formatDate, plural } from "../../i18n/format";
import type { ConversationsCopy } from "./en";

export const it: ConversationsCopy = {
  page: {
    title: "Conversazioni",
    kicker: "Posta in arrivo",
    searchLabel: "Cerca conversazioni",
    searchPlaceholder: "Cerca per nome o numero",
    searchFailed: "La ricerca non si è caricata. Riprova.",
    refreshFailed: (reason: string) => `Impossibile aggiornare (${reason}). Mostro ciò che era stato caricato prima.`,
    noneOpenLabel: "NESSUNA CONVERSAZIONE APERTA",
    noneOpen: "Scegli una conversazione per leggerne i messaggi.",
    markUnreadFailed: "Impossibile segnare la conversazione come non letta.",
  },

  list: {
    aria: "Conversazioni",
    skip: "Vai alla conversazione aperta",
    loadingOlder: "Caricamento delle conversazioni precedenti",
    loading: "Caricamento…",
    noMatchesLabel: "NESSUN RISULTATO",
    noMatches: (query: string) => `Nessuna conversazione corrisponde a "${query}".`,
    emptyLabel: "ANCORA NESSUNA CONVERSAZIONE",
    empty: "Qui compariranno i clienti che scrivono a questo numero e le risposte che invii loro.",
    olderFailed: "Le conversazioni precedenti non si sono caricate.",
    tryAgain: "Riprova",
    unread: (count: number) => ` ${plural("it", count, { one: "messaggio non letto", other: "messaggi non letti" })}`,
    markedUnread: "Segnata come non letta",
    messages: (count: number) => ` ${plural("it", count, { one: "messaggio", other: "messaggi" })}`,
  },

  thread: {
    aria: (title: string) => `Conversazione con ${title}`,
    back: "← Conversazioni",
    markUnread: "Segna come non letta",
    noMessagesLabel: "NESSUN MESSAGGIO",
    noMessages: "Nella cronologia conservata non c'è nulla di questa conversazione.",
    loadOlder: "← Carica precedenti",
    loadFailed: "I messaggi non si sono caricati. Riprova.",
    messages: "Messaggi",
    newConversation: "Nuova conversazione",
    edited: "Modificato",
    imported: "Cronologia importata",
    reactions: "Reazioni",
    openTemplates: "Apri Modelli",
  },

  types: {
    image: "Foto",
    sticker: "Sticker",
    audio: "Messaggio vocale",
    video: "Video",
    document: "Documento",
    location: "Posizione",
    contacts: "Contatto",
    reaction: "Reazione",
    edit: "Messaggio modificato",
    revoke: "Messaggio eliminato",
    unsupported: "Messaggio non supportato",
    media_placeholder: "File non disponibile",
    template: "Modello",
  },
  senders: {
    customer: "Cliente",
    you: "Tu",
    viaEccos: "Inviato tramite Eccos",
    fromApp: "Inviato dall'app WhatsApp Business",
  },
  youPrefix: (body: string) => `Tu: ${body}`,
  originalNotLoaded: "Il messaggio originale non è caricato",
  templateNamed: (name: string) => `Modello: ${name}`,
  unnamedContact: "Contatto senza nome",

  dates: {
    today: "Oggi",
    yesterday: "Ieri",
    day: (at: number) => formatDate("it", at, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
  },
  relative: {
    now: "adesso",
    minutes: (n: number) => `${n} min fa`,
    hours: (n: number) => `${n} h fa`,
    days: (n: number) => `${n} g fa`,
  },
  window: {
    closed: "Finestra chiusa: solo modelli",
    open: (remaining: string) => `Finestra aperta, restano ${remaining}`,
    hours: (n: number) => `${n} h`,
    minutes: (n: number) => `${n} min`,
  },

  body: {
    deleted: "Messaggio eliminato",
    documentFallback: "Documento",
    documentMayBeGone: "Potrebbe non essere disponibile: non ancora scaricato o scaduto.",
    location: "Posizione",
    openInMaps: "Apri nella mappa",
    reacted: (emoji: string) => `Ha reagito con ${emoji} a un messaggio`,
    removedReaction: "Ha rimosso una reazione",
    editedMessage: "Messaggio modificato",
    unsupported: "Messaggio non supportato",
    errorCode: (code: string) => `Codice errore ${code}`,
    template: "Modello",
    filledNone: "Questo invio non ha compilato nessun parametro.",
    cannotRead: "La console non riesce a leggere cosa conteneva questo messaggio di modello.",
    audio: "Messaggio vocale",
    video: "Messaggio video",
    sticker: "Sticker",
    openImage: "Apri immagine",
    attachment: "Allegato di questa conversazione",
    mediaUnavailable: "File non disponibile",
    mediaWhy: "Non ancora scaricato o scaduto.",
    download: "Scarica",
  },

  actions: {
    reply: "Rispondi",
    react: "Reagisci",
    reactWith: (emoji: string) => `Reagisci con ${emoji}`,
  },

  composer: {
    cancelReply: "Annulla risposta",
    reply: "Risposta",
    placeholder: "Scrivi una risposta",
    send: "Invia",
    sending: "Invio…",
    templateOnly:
      "Il testo libero richiede un messaggio del cliente nelle ultime 24 ore. Invia un modello approvato per raggiungerlo.",
    sendTemplate: "Invia un modello",
  },

  sendTemplate: {
    title: "Invia un modello",
    empty: "Solo un modello approvato può raggiungere un cliente fuori dalla finestra. I modelli approvati compaiono qui.",
    send: "Invia",
  },

  newConversation: {
    button: "Nuova conversazione",
    description: "WhatsApp permette a un'attività di avviare una conversazione solo con un modello approvato.",
  },
};
