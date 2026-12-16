import type { CapabilityCopy } from "./en";

export const it: CapabilityCopy = {
  tags: {
    ready: "attivo",
    pending: "in attesa",
    failed: "non riuscito",
    disconnected: "disconnesso",
    send_unverified: "invio non verificato",
    send_blocked: "invio bloccato",
  },
  suspect: "Meta ha rifiutato l'importazione della cronologia (#10). Prova l'invio prima di contarci.",
  blockLine: {
    credit_line: "La linea di credito di un vecchio fornitore resta in Meta.",
    payment: "Meta ha un problema con il metodo di pagamento dell'account.",
    restricted: "Meta ha limitato questo account WhatsApp.",
  },
  fix: {
    payment: {
      title: "Meta non riesce ad addebitare questo account",
      steps: [
        "Impostazioni aziendali → Fatturazione e pagamenti → Account → il tuo account WhatsApp",
        "Metodi di pagamento → aggiungi una carta valida, o sistema quella rifiutata",
      ],
      link: "Apri fatturazione Meta",
    },
    restricted: {
      title: "Meta ha limitato questo numero",
      steps: ["WhatsApp Manager → Qualità dell'account", "Leggi la limitazione e chiedi una revisione se è sbagliata"],
      link: "Apri WhatsApp Manager",
    },
    credit_line: {
      title: "Meta non fa ancora inviare questo numero",
      steps: [
        "Impostazioni aziendali → Fatturazione e pagamenti → Account → il tuo account WhatsApp",
        "Metodi di pagamento → Imposta come predefinito sulla tua carta",
        "Se la linea del vecchio fornitore non risulta rimossa, chiedigli di revocarla",
      ],
      link: "Apri fatturazione Meta",
    },
  },
  owner: (name: string | null, id: string) =>
    `Sistema la fatturazione nel portfolio ${name ? `${name} (ID ${id})` : `con ID ${id}`}, quello che possiede questo account WhatsApp.`,
  marks: {
    receive: "Ricevi",
    send: "Invia",
    history: {
      imported: "Cronologia",
      partial: "Cronologia importata in parte",
      pending: "Cronologia",
      not_imported: "Cronologia non importata",
      not_applicable: "Nessuna cronologia da importare",
    },
    words: { yes: "verificato", open: "non ancora verificato", no: "bloccato" },
  },
  bulkRefusal: {
    send_not_verified: "Prima prova l'invio: questo numero non ha ancora consegnato nessun messaggio.",
    send_blocked: "Meta rifiuta gli invii da questo numero. Risolvi in Numeri.",
  },
  bulkBanner: {
    blockedTitle: "Meta rifiuta gli invii da questo numero",
    howToFix: "Come risolvere",
    broadcastTitle: "Prova l'invio prima dell'invio di massa",
    scheduledTitle: "Prova l'invio prima di programmare",
    line: "Le singole risposte dalla posta in arrivo e dall'API continuano a funzionare.",
    testSending: "Prova invio",
  },
  held: {
    send_not_verified: "Parte quando l'invio è verificato, o scade.",
    send_blocked: "Parte quando Meta fa inviare questo numero, o scade.",
  },
  stalled: {
    arrival: "Non è ancora arrivato nessun messaggio con il codice.",
    delivery: "Meta non ha ancora confermato la consegna.",
  },
};
