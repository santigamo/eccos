import type { ConnectLinkCopy } from "./en";

const PAGE_LINKED = {
  title: "Uma Página do Facebook está vinculada a este número",
  body: "No Meta Business Suite, remova a Página em Configurações, Contas, Páginas e volte a este mesmo link.",
};
const NOT_FROM_APP = {
  title: "Este link não consegue conectar seu número",
  body: "Isso não depende de você. Copie o erro abaixo e envie para quem mandou o link para você.",
};

const signupErrors: ConnectLinkCopy["signupErrors"] = {
  "3441067": {
    title: "Outro portfólio empresarial tem este número",
    body: "Em geral é o seu provedor de WhatsApp anterior. Peça que ele libere o número e volte a este mesmo link.",
  },
  "3441069": {
    title: "Este número está no app comum do WhatsApp",
    body: "Passe-o para o app WhatsApp Business e volte a este mesmo link.",
  },
  "3441070": NOT_FROM_APP,
  "3441072": NOT_FROM_APP,
  "3441090": {
    title: "Outra conta do seu portfólio tem este número",
    body: "Remova-o dessa conta no Gerenciador do WhatsApp e volte a este mesmo link.",
  },
  "3441071": {
    title: "Sua conta do Facebook precisa da autenticação de dois fatores",
    body: "O portfólio que possui este número exige isso. Ative-a nas configurações de segurança do Facebook e volte a este mesmo link.",
  },
  "3441075": {
    title: "A verificação em duas etapas está ativada neste número",
    body: "É o PIN do WhatsApp do número, não o login do Facebook. Desative-o e volte a este mesmo link.",
  },
  "2655145": {
    title: "A Meta restringiu sua conta do Facebook",
    body: "Veja a restrição na Central de Suporte para Empresas da Meta ou peça a um colega da sua empresa que abra este link.",
  },
  "2655123": PAGE_LINKED,
  "2655082": PAGE_LINKED,
  "3441093": {
    title: "Este número ainda está sendo desconectado",
    body: "Isso pode levar de alguns minutos a mais de um dia. Volte a este mesmo link mais tarde.",
  },
  "2494064": {
    title: "Este número está registrado em outro serviço de WhatsApp",
    body: "Em geral é outro provedor de WhatsApp. Peça que ele libere o número e volte a este mesmo link.",
  },
};

/** The connection-link landing page, in Brazilian Portuguese. */
export const pt: ConnectLinkCopy = {
  lang: "pt",
  languageLabel: "Idioma",
  pageTitle: "Conecte seu número de WhatsApp",
  summary: "Conecte o número que sua empresa usa no app WhatsApp Business. Leva cerca de 5 minutos.",
  loading: "Verificando o link…",
  intro: [" pede que você conecte a ", " o número do seu app WhatsApp Business. O app continua funcionando como sempre."],
  sessionIntro: ["Conecte a ", " o número do seu app WhatsApp Business. O app continua funcionando como sempre."],
  beforeTitle: "Você precisa de",
  before: ["Abra em um computador, com o celular à mão para escanear um QR code", "Uma conta do Facebook (a sua pessoal serve)"],
  release: {
    lead: "Já usou este número com outro provedor de WhatsApp?",
    rest: "Peça que ele o libere antes.",
  },
  button: "Conectar com a Meta",
  ownership: "Seu número e sua conta da Meta continuam sendo seus.",
  newNumber: {
    action: "Conectar um número novo",
    line: "Para um número que não está no WhatsApp. A Meta envia um código por SMS.",
    onApp: {
      title: "Este número está no app WhatsApp Business",
      body: "Use o botão Conectar com a Meta, ou um número que não está no WhatsApp.",
    },
  },
  back: "Voltar sem conectar",
  returning: "Voltando…",
  preparing: "Preparando…",
  connecting: "Conectando…",
  connectedTitle: "Conectado.",
  connected: (phone, workspace) =>
    `${phone ?? "Seu número"} agora funciona com ${workspace}. Nada muda no seu celular. Você pode fechar esta página.`,
  leftOut: (inviter) => `Alguns números ficaram de fora: este espaço de trabalho não pode adicionar números novos agora. Avise ${inviter}.`,
  pending: (inviter) =>
    `Sua conta do WhatsApp está conectada, mas o número ainda não está pronto. ${inviter} vai concluir. Você pode fechar esta página.`,
  unknown: (inviter) =>
    `Estamos verificando se seu número foi conectado. ${inviter} vai confirmar. Não comece de novo.`,
  busy: "Já há uma conexão em andamento com este link. Espere um minuto e comece de novo.",
  notPrepared: "Não foi possível preparar a conexão. Feche a janela da Meta e comece de novo.",
  cancelled: "Nada foi conectado. Você pode começar de novo com o mesmo link.",
  lost: {
    title: "O Eccos perdeu a janela da Meta",
    line: "Ela pode continuar aberta. Se estiver, você pode terminar lá.",
    question: "Você terminou na Meta?",
    finished: "Sim, terminei",
    reopen: "Não, reabrir a Meta",
    stillOpen: { line: "Ainda está na janela da Meta ou já terminou?", action: "Ver o que fazer" },
    told: {
      title: "Seu número ainda não está conectado",
      line: "O que você fez na Meta não chegou ao Eccos.",
      detail: "Tente abrir o link de novo em outro navegador e repetir a conexão.",
      copy: { action: "Copiar link" },
      notFinished: "Voltar, não terminei",
      again: (inviter: string) => `Se acontecer de novo, avise ${inviter}.`,
    },
  },
  signupErrors,
  unknownError: "A Meta não conectou o número",
  notConnected: "Não conectado",
  reported: (code, session) => (session ? `Erro da Meta ${code} · sessão ${session}` : `Erro da Meta ${code}`),
  copyLabels: { copy: "Copiar", copied: "Copiado", failed: "Falha ao copiar" },
  gone: (inviter) => `Este link não funciona mais. Peça um novo a ${inviter}.`,
  sender: "quem enviou o link para você",
  owned: (inviter) => `A conta da Meta deste número já está conectada em outro lugar. Avise ${inviter}.`,
  noWaba: "A Meta não compartilhou nenhuma conta do WhatsApp. Comece de novo e conclua todas as etapas na janela da Meta.",
  closed: (inviter) => `Este espaço de trabalho não pode adicionar números agora. Avise ${inviter}.`,
  failed: "Não foi possível concluir a conexão. Comece de novo com o mesmo link.",
  attemptExpired: "Essa tentativa demorou demais. Comece de novo com o mesmo link.",
  popupBlocked: (host) => `Seu navegador bloqueou a janela da Meta. Permita pop-ups para ${host} e clique de novo.`,
  closeMeta: "Feche a janela da Meta e tente de novo.",
  scriptBlocked: "O script da Meta não carregou. Desative qualquer bloqueador nesta página e recarregue.",
  unavailable: (inviter) => `A conexão não está disponível agora. Avise ${inviter}.`,
  limited: "Tentativas demais. Espere alguns minutos e abra o link de novo.",
  unreachable: "Não foi possível acessar o Eccos. Verifique sua conexão e recarregue a página.",
  mail: {
    notes: {
      connected: "Abra Números para definir para onde as mensagens dele são reenviadas.",
      connected_partly:
        "Alguns números ficaram de fora, porque este espaço de trabalho não pode adicionar números novos agora. Abra Números para ver quais estão conectados.",
    },
    reasons: {
      unknown: "A conexão foi interrompida antes de o resultado ser conhecido. Abra Números para ver se o número está lá.",
      pending: "A Meta conectou a conta, mas o número não está pronto. Abra Números para ver o que falta.",
      denied: "A Meta encerrou a conexão antes de associar um número.",
      owned: "Essa conta do WhatsApp Business já está conectada a outro espaço de trabalho do Eccos.",
      no_waba: "O login da Meta não compartilhou nenhuma conta do WhatsApp Business.",
      subscription_required: "Este espaço de trabalho não pode adicionar números novos.",
      failed: "Não foi possível concluir a conexão.",
    },
    connected: {
      subject: "Um número foi conectado a {{workspace}}",
      preheader: "Um número foi conectado pelo seu link de conexão.",
      heading: "Um número foi conectado",
      lead: ["Um número foi conectado a ", " pelo seu link de conexão."],
    },
    failed: {
      subject: "Uma conexão com {{workspace}} não foi concluída",
      preheader: "Seu link de conexão foi usado, mas o número não foi conectado.",
      heading: "Uma conexão não foi concluída",
      lead: ["Alguém usou seu link de conexão de ", ", mas o número não foi conectado."],
    },
    open: "Abrir Números",
    paste: "Se o botão não funcionar, cole isto no navegador:",
    why: "Você recebe isto porque criou um link de conexão para este espaço de trabalho.",
    tagline: "Eccos · a API oficial do WhatsApp Cloud, em uma infraestrutura sua.",
  },
};
