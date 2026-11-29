import type { AttachTokenCopy } from "./en";

export const pt: AttachTokenCopy = {
  page: { title: "Conectar com token", kicker: "Conexão" },

  panel: {
    title: "Conectar com token",
    descriptionBefore:
      "Para um token emitido pelo próprio app da Meta deste deployment: o token do número de teste da Cloud API, ou um token de usuário do sistema do mesmo app. Um espaço de trabalho gerenciado conecta o próprio número com ",
    connectWithMeta: "Conectar com a Meta",
    descriptionAfter: " na página Números.",
    token: "Token de acesso da Meta",
    onlyThisApp: "Somente o app da Meta deste deployment · Tokens de teste expiram em cerca de um dia",
    nothingStored: "Nada é guardado neste navegador. Quando um token de teste expirar, cole um novo aqui para renová-lo: o número continua conectado.",
    attach: "Conectar número",
    attaching: "Conectando…",
  },

  candidates: {
    intro: "Este token alcança mais de uma conta do WhatsApp Business. Nada foi conectado: escolha a que deve ser conectada.",
    noPhone: "Sem número de telefone",
  },

  question: {
    explain:
      "A Meta aceitou este token, mas não disse qual conta do WhatsApp Business ele alcança; um token de usuário do sistema geralmente não diz. Nada foi conectado. Digite o ID da conta, se souber, e a Meta será consultada para saber se este token consegue lê-la.",
    label: "ID da conta do WhatsApp Business",
    hint: "Aparece em Contas do WhatsApp, nas configurações da empresa · Somente dígitos",
  },
};
