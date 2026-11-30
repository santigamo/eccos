import type { ApiKeysCopy } from "./en";

export const pt: ApiKeysCopy = {
  page: { title: "Chaves de API", kicker: "Integração" },

  adminOnly: {
    title: "Somente proprietários ou admins",
    detail: "Um proprietário ou admin deste espaço de trabalho cria e revoga as chaves de API dele. Peça uma a um deles.",
  },

  keys: {
    title: "Chaves",
    description: "As chaves permitem que o seu servidor envie mensagens e exporte dados pela API do Eccos em nome deste espaço de trabalho.",
    label: "Rótulo",
    placeholder: "ex.: servidor de produção",
    create: "Criar chave",
    creating: "Criando…",
  },

  send: {
    title: "Enviar uma mensagem",
    description:
      "O seu servidor envia com uma chave no cabeçalho Authorization. O exemplo usa a conta do WhatsApp deste espaço de trabalho e uma chave nova assim que você criar uma.",
    guide: "Ler o guia da API",
  },

  issued: {
    title: "Nova chave",
    warning:
      "Copie agora. Você não vai ver esta chave de novo: o Eccos guarda só o hash dela. O exemplo de envio abaixo a usa até você clicar em Concluir.",
    done: "Concluir",
  },

  table: {
    empty: "Ainda não há chaves",
    emptyBody: "As chaves que você criar aparecem aqui. O seu servidor precisa de uma para enviar pela API; Conversas neste console funciona sem ela.",
    key: "Chave",
    created: "Criada",
    actions: "Ações",
    unlabelled: "Sem rótulo",
    revoke: "Revogar",
    revoked: "Revogada",
  },

  revoke: {
    title: "Revogar esta chave?",
    body: "As requisições que a usarem serão recusadas daqui em diante. Não dá para desfazer.",
    alreadyRevoked: "Esta chave já foi revogada. Recarregue a página para ver o estado dela.",
    cancel: "Cancelar",
    confirm: "Revogar chave",
    revoking: "Revogando…",
  },

  copy: { copy: "Copiar", copied: "Copiado", failed: "Falha ao copiar" },
};
