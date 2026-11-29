import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

export const pt: ErrorCopy = {
  failure: {
    unauthenticated: { title: "Sessão encerrada", detail: "Esta sessão não está mais conectada. Entre de novo para continuar." },
    unreachable: { title: "Não foi possível acessar o gateway" },
    forbidden: {
      "no-organization": {
        title: "Ainda sem espaço de trabalho",
        detail: "Esta conta não pertence a nenhum espaço de trabalho. Crie um para conectar um número de WhatsApp, ou peça a um admin que convide você para o dele.",
      },
      "select-organization": {
        title: "Escolha um espaço de trabalho",
        detail: "Você faz parte de mais de um espaço de trabalho e nenhum foi escolhido nesta sessão. Escolha aquele em que quer trabalhar.",
      },
      "not-a-member": {
        title: "Não é o seu espaço de trabalho",
        detail: "Esta sessão não é membro do espaço de trabalho que pediu. Entre com a conta que pertence a ele, ou peça um convite a um admin.",
      },
      "missing-permission": {
        title: "Não disponível para a sua função",
        detail: "A sua função neste espaço de trabalho não permite isso. Peça a um proprietário ou admin que a amplie.",
      },
      "totp-required": {
        title: "Configure a autenticação de dois fatores",
        detail: "Esta ação é protegida. Configure a autenticação de dois fatores em Configurações e tente de novo.",
      },
      "reauth-required": {
        title: "Confirme que é você",
        detail: "Esta ação pede o seu código de dois fatores de novo. Tente mais uma vez e confirme quando for pedido.",
      },
      "workspace-changed": { title: "Espaço de trabalho alterado", detail: "Você trocou de espaço de trabalho em outra aba. Recarregue esta página." },
      other: { title: "Não permitido" },
    },
  },

  readiness: {
    "no-public-origin": "Este gateway ainda não está pronto para conectar: ele não tem um endereço público. Fale com quem o administra.",
    "account-inactive": "A conta deste espaço de trabalho não está ativa, então não é possível conectar números.",
  },

  connect: {
    failures: {
      state: "A tentativa de conexão expirou antes de a Meta responder. Comece de novo.",
      denied: "A Meta encerrou a conexão antes de adicionar um número. Nada mudou aqui.",
      owned:
        "Essa conta do WhatsApp Business já está conectada a outro espaço de trabalho do Eccos. Nada foi adicionado aqui. Se ela é da sua empresa, peça a um admin desse espaço que convide você.",
      no_waba: "Esse login da Meta ainda não tem uma conta do WhatsApp Business. Crie uma e conecte de novo.",
      subscription_required: "Este espaço de trabalho não pode adicionar números novos, então os novos ficaram de fora.",
      failed: "Não foi possível concluir a conexão. Tente de novo.",
    },
    subscriptionRequired: "Para adicionar um número novo é preciso uma assinatura ativa, então os novos ficaram de fora.",
    openBilling: "Abrir cobrança",
    skipped: (count: number) =>
      plural("pt", count, {
        one: "1 conta do WhatsApp Business foi ignorada: ela já está conectada a outro espaço de trabalho do Eccos.",
        other: `${count} contas do WhatsApp Business foram ignoradas: elas já estão conectadas a outro espaço de trabalho do Eccos.`,
      }),
    ownedByYourWorkspace: (name: string) =>
      `Essa conta do WhatsApp Business já está conectada ao seu espaço de trabalho "${name}". Nada foi adicionado aqui. Abra esse espaço para usar o número.`,
    cancelled: "A janela da Meta foi fechada antes de conectar um número. Nada mudou. Comece de novo quando quiser.",
    cancelledAtQr:
      "A janela da Meta foi fechada na etapa do código QR. Nada mudou. Se a Meta disse que o número não tem atividade, use-o no app WhatsApp Business por cerca de uma semana e tente de novo.",
    popupBlocked: (host: string) =>
      `Seu navegador bloqueou a janela da Meta. Clique no ícone de pop-up bloqueado à direita da barra de endereço (ou abra o cadeado e depois Configurações do site), permita pop-ups para ${host} e clique de novo.`,
    popupHint: (host: string) =>
      `Não está vendo a janela da Meta? Ela pode estar atrás desta. Se nada abriu, permita pop-ups para ${host} e comece de novo.`,
    notPrepared: "Não foi possível preparar a conexão. Feche a janela da Meta e comece de novo.",
    closeAndRetry: "Feche a janela da Meta e tente de novo.",
    sdkRequired:
      "Para conectar um número que já está no app WhatsApp Business é preciso o script da Meta, que não carregou. Verifique se há um bloqueador ou uma extensão e tente de novo. Não use a outra opção: ela tiraria o número do app.",
    unexpected: (detail: string) => `Algo deu errado (${detail}). Tente de novo.`,
  },

  send: {
    subscription_required: {
      title: "Os envios estão pausados",
      detail: "Este espaço de trabalho não tem uma assinatura ativa, então nada foi enviado. Reative-a em Configurações, em Cobrança.",
    },
    rate_limited: {
      title: "Limite de envios atingido",
      detail: "Este espaço de trabalho atingiu o limite de envios. Ele é compartilhado com a API, então espere um pouco e tente de novo.",
    },
    no_phone: {
      title: "Número não está mais disponível",
      detail: "Esse número não está mais registrado nesta conta do WhatsApp Business. Recarregue a página e escolha outro.",
    },
    recipient_not_allowlisted: {
      title: "Destinatário não permitido",
      detail:
        "Este destinatário não está na lista permitida do número de teste. Adicione-o em WhatsApp > Configuração da API, no App Dashboard da Meta, e tente de novo.",
    },
    template_not_found: {
      title: "Modelo não disponível",
      detail: "A Meta não tem uma tradução aprovada deste modelo no idioma escolhido. Veja o status dele no Gerenciador do WhatsApp.",
    },
    in_progress: {
      title: "Envio não confirmado",
      detail: "Uma tentativa anterior deste envio não foi confirmada e talvez já tenha sido enviada. Confira a conversa antes de enviar de novo.",
    },
    unknown: {
      title: "Envio não confirmado",
      detail: "A Meta não confirmou este envio, então ele talvez já tenha sido enviado. Confira a conversa antes de enviar de novo.",
    },
    key_reused: {
      title: "Envio não repetido",
      detail: "Este envio já foi usado para outra mensagem. Recarregue a página e tente de novo.",
    },
    parameter_mismatch: {
      title: "Os parâmetros não batem",
      detail: "A Meta esperava outros parâmetros para este modelo. O conteúdo aprovado pode ter mudado desde que a página carregou.",
    },
    window_closed: {
      title: "Fora da janela de 24 horas",
      detail: "O WhatsApp só permite texto livre até 24 horas depois da última mensagem do cliente. Envie um modelo aprovado.",
    },
    graph: { title: "A Meta recusou o envio", detail: "A Meta recusou a mensagem sem dizer por quê." },
  },
};
