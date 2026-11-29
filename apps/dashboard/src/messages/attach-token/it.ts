import type { AttachTokenCopy } from "./en";

export const it: AttachTokenCopy = {
  page: { title: "Collega con token", kicker: "Connessione" },

  panel: {
    title: "Collega con token",
    descriptionBefore:
      "Per un token emesso dall'app Meta di questo deployment: il token del numero di prova della Cloud API, o un token di utente di sistema della stessa app. Uno spazio di lavoro gestito collega il proprio numero con ",
    connectWithMeta: "Collega con Meta",
    descriptionAfter: " nella pagina Numeri.",
    token: "Token di accesso Meta",
    onlyThisApp: "Solo l'app Meta di questo deployment · I token di prova scadono in circa un giorno",
    nothingStored: "Nulla viene salvato in questo browser. Quando un token di prova scade, incollane uno nuovo qui per rinnovarlo: il numero resta collegato.",
    attach: "Collega numero",
    attaching: "Collegamento…",
  },

  candidates: {
    intro: "Questo token raggiunge più di un account WhatsApp Business. Non è stato collegato nulla: scegli quello da collegare.",
    noPhone: "Nessun numero di telefono",
  },

  question: {
    explain:
      "Meta ha accettato questo token ma non ha detto quale account WhatsApp Business raggiunge: di solito un token di utente di sistema non lo dice. Non è stato collegato nulla. Inserisci l'ID dell'account se lo conosci, e a Meta verrà chiesto se questo token può leggerlo.",
    label: "ID dell'account WhatsApp Business",
    hint: "Si trova in Account WhatsApp, nelle impostazioni dell'azienda · Solo cifre",
  },
};
