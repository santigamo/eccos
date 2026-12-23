import type { ContractCopy } from "./en";

export const it: ContractCopy = {
  notice: {
    before: "Creando lo spazio di lavoro accetti il",
    link: "contratto di Eccos (in inglese)",
    after: "e confermi di usare Eccos per un'attività imprenditoriale o professionale.",
  },
  dialog: {
    title: (date: string) => `Nuovo contratto in vigore dal ${date}`,
    titleInForce: "Accetta il contratto per continuare",
    body: (workspace: string, date: string) =>
      `Come proprietario, lo accetti per tutto lo spazio di lavoro ${workspace}. Puoi chiudere questo avviso e decidere più avanti, fino al ${date}.`,
    bodyInForce: (workspace: string, date: string) =>
      `Si applica dal ${date} e un proprietario deve accettarlo per lo spazio di lavoro ${workspace}. Nel frattempo i tuoi messaggi, l'API e l'inoltro continuano a funzionare.`,
    read: "Leggi il contratto (in inglese)",
    accept: "Accetta il contratto",
    accepting: "Accettazione in corso…",
    retry: "Al momento non è possibile registrare l'accettazione. Riprova.",
    changed: "Il contratto è cambiato mentre questa pagina era aperta. Leggi quello attuale e accettalo.",
    exits: "Senza accettare",
    exportHow: "Per esportare i tuoi dati, crea una chiave API e segui la",
    exportGuide: "guida all'esportazione",
    apiKeys: "Chiavi API",
    billing: "Fatturazione",
    switchWorkspace: "Cambia spazio di lavoro",
  },
};
