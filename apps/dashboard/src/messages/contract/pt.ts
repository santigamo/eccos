import type { ContractCopy } from "./en";

export const pt: ContractCopy = {
  notice: {
    before: "Ao criar o espaço de trabalho, você aceita o",
    link: "contrato do Eccos (em inglês)",
    after: "e confirma que usa o Eccos para uma atividade empresarial ou profissional.",
  },
  dialog: {
    title: (date: string) => `Novo contrato a partir de ${date}`,
    titleInForce: "Aceite o contrato para continuar",
    body: (workspace: string, date: string) =>
      `Como proprietário, você o aceita para todo o espaço de trabalho ${workspace}. Você pode fechar este aviso e decidir depois, até ${date}.`,
    bodyInForce: (workspace: string, date: string) =>
      `Ele se aplica desde ${date} e um proprietário precisa aceitá-lo para o espaço de trabalho ${workspace}. Enquanto isso, suas mensagens, a API e o reenvio continuam funcionando.`,
    read: "Ler o contrato (em inglês)",
    accept: "Aceitar o contrato",
    accepting: "Aceitando…",
    retry: "Não foi possível registrar a aceitação agora. Tente novamente.",
    changed: "O contrato mudou enquanto esta página estava aberta. Leia o atual e aceite-o.",
    exits: "Sem aceitar",
    exportHow: "Para exportar seus dados, crie uma chave de API e siga o",
    exportGuide: "guia de exportação",
    apiKeys: "Chaves de API",
    billing: "Cobrança",
    switchWorkspace: "Trocar de espaço de trabalho",
  },
};
