import { plural } from "../../i18n/format";
import type { BillingNoticeCopy } from "./en";

export const it: BillingNoticeCopy = {
  closed: "Questo spazio di lavoro non può aggiungere nuovi numeri.",
  closedMember: "Per aggiungere un nuovo numero serve un abbonamento attivo. Chiedi a un proprietario o admin di questo spazio di lavoro di attivarlo.",
  closedPrice: (euros: number, numbers: number) =>
    `Per aggiungere un nuovo numero serve un abbonamento attivo: ${euros} € al mese + IVA per ${plural("it", numbers, { one: `${numbers} numero`, other: `${numbers} numeri` })}. Il prezzo segue i numeri che colleghi.`,
  reconnect: (billing: boolean, canSend: boolean) =>
    `${billing ? "Senza abbonamento, " : ""}la procedura di Meta finisce lasciando fuori il nuovo numero. I numeri già collegati ${canSend ? "continuano a funzionare e si possono ricollegare." : "si possono ricollegare; continuano a ricevere ma non possono inviare."}`,
  paused: "Invio e inoltro sono in pausa.",
  storedUnknown: "I messaggi in arrivo sono conservati al sicuro.",
  stored: (messages: number) =>
    plural("it", messages, {
      one: `${messages} messaggio in arrivo è conservato al sicuro.`,
      other: `${messages} messaggi in arrivo sono conservati al sicuro.`,
    }),
  subscribeToResume: "Abbonati per riprendere.",
  askToSubscribe: "Chiedi a un proprietario o admin di questo spazio di lavoro di abbonarsi.",
  manage: "Gestisci fatturazione",
  start: "Inizia abbonamento",
  gateTitle: "Abbonamento",
  noPerMessage: " Eccos non fa pagare per messaggio.",
  comeBack: " Quando è attivo, torna qui per collegare il tuo numero.",
};
