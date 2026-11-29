import { formatDate, plural } from "../../i18n/format";
import type { ConversationsCopy } from "./en";

export const pt: ConversationsCopy = {
  page: {
    title: "Conversas",
    kicker: "Caixa de entrada",
    searchLabel: "Buscar conversas",
    searchPlaceholder: "Buscar por nome ou número",
    searchFailed: "A busca não carregou. Tente de novo.",
    refreshFailed: (reason: string) => `Não foi possível atualizar (${reason}). Mostrando o que tinha carregado antes.`,
    noneOpenLabel: "NENHUMA CONVERSA ABERTA",
    noneOpen: "Escolha uma conversa para ler as mensagens dela.",
    markUnreadFailed: "Não foi possível marcar a conversa como não lida.",
  },

  list: {
    aria: "Conversas",
    skip: "Ir para a conversa aberta",
    loadingOlder: "Carregando conversas anteriores",
    loading: "Carregando…",
    noMatchesLabel: "SEM RESULTADOS",
    noMatches: (query: string) => `Nenhuma conversa corresponde a "${query}".`,
    emptyLabel: "AINDA SEM CONVERSAS",
    empty: "Aqui vão aparecer os clientes que escrevem para este número e as respostas enviadas a eles.",
    olderFailed: "As conversas anteriores não carregaram.",
    tryAgain: "Tentar de novo",
    unread: (count: number) => ` ${plural("pt", count, { one: "mensagem não lida", other: "mensagens não lidas" })}`,
    markedUnread: "Marcada como não lida",
    messages: (count: number) => ` ${plural("pt", count, { one: "mensagem", other: "mensagens" })}`,
  },

  thread: {
    aria: (title: string) => `Conversa com ${title}`,
    back: "← Conversas",
    markUnread: "Marcar como não lida",
    noMessagesLabel: "SEM MENSAGENS",
    noMessages: "Não há nada desta conversa no histórico mantido.",
    loadOlder: "← Carregar anteriores",
    loadFailed: "As mensagens não carregaram. Tente de novo.",
    messages: "Mensagens",
    newConversation: "Nova conversa",
    edited: "Editada",
    imported: "Histórico importado",
    reactions: "Reações",
    openTemplates: "Abrir Modelos",
  },

  types: {
    image: "Foto",
    sticker: "Figurinha",
    audio: "Mensagem de áudio",
    video: "Vídeo",
    document: "Documento",
    location: "Localização",
    contacts: "Contato",
    reaction: "Reação",
    edit: "Mensagem editada",
    revoke: "Mensagem apagada",
    unsupported: "Mensagem não compatível",
    media_placeholder: "Arquivo indisponível",
    template: "Modelo",
  },
  senders: {
    customer: "Cliente",
    you: "Você",
    viaEccos: "Enviada pelo Eccos",
    fromApp: "Enviada pelo app WhatsApp Business",
  },
  youPrefix: (body: string) => `Você: ${body}`,
  originalNotLoaded: "A mensagem original não está carregada",
  templateNamed: (name: string) => `Modelo: ${name}`,
  unnamedContact: "Contato sem nome",

  dates: {
    today: "Hoje",
    yesterday: "Ontem",
    day: (at: number) => formatDate("pt", at, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
  },
  relative: {
    now: "agora mesmo",
    minutes: (n: number) => `há ${n} min`,
    hours: (n: number) => `há ${n} h`,
    days: (n: number) => `há ${n} d`,
  },
  window: {
    closed: "Janela fechada: só modelos",
    open: (remaining: string) => `Janela aberta, restam ${remaining}`,
    hours: (n: number) => `${n} h`,
    minutes: (n: number) => `${n} min`,
  },

  body: {
    deleted: "Mensagem apagada",
    documentFallback: "Documento",
    documentMayBeGone: "Pode estar indisponível: ainda não baixado ou expirado.",
    location: "Localização",
    openInMaps: "Abrir no mapa",
    reacted: (emoji: string) => `Reagiu com ${emoji} a uma mensagem`,
    removedReaction: "Removeu uma reação",
    editedMessage: "Mensagem editada",
    unsupported: "Mensagem não compatível",
    errorCode: (code: string) => `Código de erro ${code}`,
    template: "Modelo",
    filledNone: "Este envio não preencheu nenhum parâmetro.",
    cannotRead: "O console não consegue ler o que esta mensagem de modelo continha.",
    audio: "Mensagem de áudio",
    video: "Mensagem de vídeo",
    sticker: "Figurinha",
    openImage: "Abrir imagem",
    attachment: "Anexo desta conversa",
    mediaUnavailable: "Arquivo indisponível",
    mediaWhy: "Ainda não baixado ou expirado.",
    download: "Baixar",
  },

  actions: {
    reply: "Responder",
    react: "Reagir",
    reactWith: (emoji: string) => `Reagir com ${emoji}`,
  },

  composer: {
    cancelReply: "Cancelar resposta",
    reply: "Resposta",
    placeholder: "Escreva uma resposta",
    send: "Enviar",
    sending: "Enviando…",
    templateOnly:
      "O texto livre exige uma mensagem do cliente nas últimas 24 horas. Envie um modelo aprovado para alcançá-lo.",
    sendTemplate: "Enviar um modelo",
  },

  sendTemplate: {
    title: "Enviar um modelo",
    empty: "Só um modelo aprovado alcança um cliente fora da janela. Os modelos aprovados aparecem aqui.",
    send: "Enviar",
  },

  newConversation: {
    button: "Nova conversa",
    description: "O WhatsApp só deixa uma empresa iniciar uma conversa com um modelo aprovado.",
  },
};
