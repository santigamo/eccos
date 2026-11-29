import type { TestSendingCopy } from "./en";

export const it: TestSendingCopy = {
  title: "Prova invio",
  description: "Un messaggio da un altro telefono, una risposta da Eccos.",
  inConversations: { before: "Ti scrivono già dei clienti? Rispondi a uno in", link: "Conversazioni", after: "e hai finito." },
  write: {
    send: "Da un altro telefono, invia",
    to: "a",
    note: "Usa un telefono personale, non quello con l'app Business.",
    receivedFrom: (number: string) => `Ricevuto da ${number}`,
    copyMessage: "Copia messaggio",
    copyNumber: "Copia numero",
    qrLabel: (number: string) => `Codice QR che apre WhatsApp con il messaggio per ${number}`,
    scan: "Oppure scansiona questo QR: WhatsApp si apre con il messaggio già scritto.",
    waiting: "In attesa del tuo messaggio.",
  },
  reply: {
    text: "Invia la risposta da Eccos",
    note: "Compare anche nell'app Business. È normale.",
    action: "Invia risposta",
    failed: "Non siamo riusciti a inviare la risposta. Riprova tra un momento.",
  },
  delivered: {
    text: "Meta la consegna",
    note: "Aspettiamo la consegna, non solo l'invio.",
    waiting: "In attesa della conferma di consegna di Meta.",
    refused: (reason: string | null) => `Meta non ha consegnato la risposta${reason ? `: ${reason}` : ""}.`,
  },
  onePhone: "Hai un solo telefono? Salta questo passaggio: il primo messaggio consegnato lo verifica.",
  tryAgain: "Riprova",
  verified: {
    kicker: "Invio verificato",
    title: "Il tuo numero può inviare e ricevere",
    line: "Meta ha consegnato la risposta, quindi questo numero può inviare in massa.",
    broadcast: "Crea un invio di massa",
    done: "Fatto",
  },
  blocked: {
    kicker: "Invio bloccato",
    metaError: (code: string) => `Errore Meta ${code}`,
    fixInMeta: "Risolvi in Meta",
    retest: "Ho risolto, riprova il test",
    guide: "Guida",
  },
};
