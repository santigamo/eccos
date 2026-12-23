import type { AlertsCopy } from "./en";

export const it: AlertsCopy = {
  yourNumber: "il tuo numero",
  send_blocked: {
    title: (phone: string) => `Meta rifiuta i messaggi di ${phone}`,
    action: "Come risolvere",
  },
  access_denied: {
    title: (phone: string) => `Meta nega l'accesso a ${phone}`,
    line: "Gli invii falliscono con #131005 (Access denied) e non sembra la restrizione di 24 ore dell'app WhatsApp Business. Spesso il metodo di pagamento dell'account è ancora legato a un fornitore precedente.",
    action: "Vedi i messaggi non inviati",
  },
  webhook_failing: {
    title: "Il tuo strumento non riceve i messaggi",
    line: (phone: string) =>
      `Il tuo URL di inoltro continua a rifiutare ciò che Eccos gli invia per ${phone}. I messaggi restano salvati e puoi inoltrarli di nuovo quando risponde.`,
    action: "Vedi gli inoltri non riusciti",
  },
  waba_disconnected: {
    title: (phone: string) => `${phone} è disconnesso`,
    line: "Eccos non invia né riceve più per questo numero. Ricollegalo per riprendere.",
    coexistenceLine:
      "Questo numero è uscito dalla WhatsApp Cloud API, probabilmente perché l'app WhatsApp Business non viene aperta da giorni. Apri l'app WhatsApp Business o ricollega il numero per riprendere.",
    action: "Apri Numeri",
  },
  connect_failed: {
    title: "Il collegamento del numero è fallito due volte",
    line: (code: string | null) =>
      `Meta ha fermato gli ultimi due tentativi${code ? ` (#${code})` : ""}. Riprova da Numeri: se Meta mostra l'errore, Eccos ti dice come risolverlo.`,
    action: "Apri Numeri",
  },
  label: "Avvisi",
  dismiss: "Ignora",
};
