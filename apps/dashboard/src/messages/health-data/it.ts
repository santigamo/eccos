import type { HealthDataCopy } from "./en";

export const it: HealthDataCopy = {
  title: "Dati sanitari",
  question: "Questo spazio di lavoro tratta abitualmente dati sanitari?",
  notRegular: "Un singolo messaggio che qualcuno ti invia di sua iniziativa non conta come trattamento abituale.",

  notice: {
    reason: "Uno dei tuoi numeri è nella categoria salute di WhatsApp.",
    action: "Rispondi in Impostazioni",
    dismiss: "Ignora",
  },

  panel: {
    description: "Indica a Eccos se tratti abitualmente dati sanitari, come fa una clinica. Limita per quanto tempo si conservano le conversazioni.",
    unanswered: "Senza risposta",
    yes: "Sì",
    no: "No",
    answeredOn: (date: string) => `Risposta data il ${date}.`,
    whileYes: "Le conversazioni si conservano al massimo per 90 giorni. Passare a no toglie questo limite e lascia invariata la durata della cronologia.",
    ownerOnly: "Solo un proprietario di questo spazio di lavoro può rispondere.",
    answerYes: "Sì, abitualmente",
    answerNo: "No",
    changeToYes: "Passa a sì",
    changeToNo: "Passa a no",
    saving: "Salvataggio…",
    failed: "Impossibile confermare la risposta. Riprova.",
  },

  dialog: {
    title: "Questo spazio di lavoro tratta abitualmente dati sanitari",
    limit: "Eccos conserverà le sue conversazioni al massimo per 90 giorni.",
    twoFactor: "Chiedi a tutti i membri di attivare la verifica in due passaggi. In Impostazioni vedi a chi manca.",
    disclaimer: "Eccos non è progettato né certificato per i dati sanitari; chiedi al tuo consulente.",
    recommended: (window: string) => `${window} (consigliato)`,
    forGood: "Vengono eliminati per sempre.",
    cancel: "Annulla",
    confirm: "Rispondi sì",
    confirmDelete: "Rispondi sì ed elimina la cronologia precedente",
  },

  members: {
    title: "Membri senza verifica in due passaggi",
    none: "Tutti i membri hanno attivato la verifica in due passaggi.",
    unreadable: "Impossibile leggere quali membri hanno la verifica in due passaggi.",
  },

  limit: {
    window: "Questo spazio di lavoro tratta dati sanitari, quindi le conversazioni si conservano al massimo per 90 giorni.",
    answer: "Ora le conversazioni si conservano per più di 90 giorni. Scegli una durata e rispondi di nuovo.",
    storage:
      "Questo spazio di lavoro tratta dati sanitari, quindi le conversazioni si conservano al massimo per 90 giorni. Scegli prima una durata di 90 giorni o meno in Cronologia delle conversazioni.",
  },
};
