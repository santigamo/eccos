import type { AgentsCopy } from "./en";

export const pt: AgentsCopy = {
  consent: {
    tab: "Conectar um agente · Eccos",
    title: "Conectar um agente",
    intro: "Um agente pede para agir em seu nome em um espaço de trabalho. Ele nunca poderá fazer mais do que sua função ali permite.",
    agent: "Agente",
    returnsTo: "Volta para",
    workspace: "Espaço de trabalho",
    nameNote: "Quem configurou o agente escolheu o nome dele. Permita só se você reconhecer o endereço para o qual ele volta.",
    mayLabel: "Ele poderá",
    offline: "Ele continua conectado até você revogá-lo em Configurações → Agentes conectados.",
    allow: "Permitir",
    deny: "Negar",
    expired: "Esta solicitação expirou ou já foi respondida. Volte ao seu agente e conecte de novo.",
    nothing: "Nada para aprovar",
    chooseFirst: {
      title: "Escolha antes um espaço de trabalho",
      body: "O agente trabalha em um único espaço de trabalho. Escolha-o e volte a esta etapa.",
      action: "Escolher espaço de trabalho",
    },
    scopes: {
      "eccos:view": {
        title: "Ver o espaço de trabalho",
        detail: "Status, números, modelos e registros. O conteúdo das mensagens e os números que ele ler podem chegar ao provedor do modelo do agente.",
      },
      "eccos:operate": {
        title: "Operar as entregas",
        detail: "Tentar entregas de novo, cancelar transmissões e envios agendados, e ler a configuração do webhook.",
      },
      "eccos:send": {
        title: "Enviar mensagens",
        detail: "Modelos de teste, texto, transmissões e envios agendados. São mensagens reais para pessoas reais, e a Meta cobra por elas.",
      },
      "eccos:configure": {
        title: "Configurar o espaço de trabalho",
        detail: "Modelos, reinscrever um número nos webhooks da Meta, verificar um número de novo e as configurações do telefone.",
      },
      "eccos:administer": {
        title: "Administrar o espaço de trabalho",
        detail: "O link de conexão, as chaves de API (entregues por um link de uso único, o agente nunca as vê), o status da cobrança e liberar os eventos retidos enquanto o reenvio estava pausado. A assinatura e o pagamento ficam no console.",
      },
    },
  },

  workspace: {
    tab: "Escolha um espaço de trabalho · Eccos",
    title: "Escolha um espaço de trabalho",
    intro: "O agente vai trabalhar só no espaço de trabalho que você escolher. Para usar outro, conecte de novo.",
    yours: "Seus espaços de trabalho",
    retry: "Não foi possível escolher esse espaço de trabalho agora. Tente de novo.",
  },

  approve: {
    tab: "Aprovar ações sensíveis · Eccos",
    title: "Aprovar ações sensíveis",
    asked: (agent, tool, workspace) => `${agent} pediu para executar ${tool} em ${workspace}.`,
    once: "Só esta ação: o agente pode executá-la uma vez, exatamente como aparece aqui, nos próximos 10 minutos.",
    scope:
      "Tudo por 24 horas: o agente pode criar e revogar chaves de API, criar o link de conexão e iniciar uma sessão de conexão, e reinscrever os webhooks sem perguntar de novo. Você pode encerrar antes em Configurações.",
    stepUp: "Você vai confirmar com o código do seu app autenticador.",
    submitOnce: "Aprovar só esta ação",
    submit: "Aprovar tudo por 24 horas",
    pending: "Aprovando…",
    done: {
      title: "Aprovado",
      once: (until) => `O agente pode executar esta ação uma vez, até ${until}. Volte a ele e peça para tentar de novo.`,
      body: (until) => `O agente pode usar ações sensíveis até ${until}. Volte a ele e peça para tentar de novo.`,
    },
    gone: { title: "Nada para aprovar", body: "Esta solicitação expirou, já foi respondida ou é de outra conta. Peça ao agente para tentar de novo." },
    forbidden: "Só um proprietário ou admin do espaço de trabalho pode aprovar isto.",
    failed: "Não foi possível aprovar agora. Tente de novo.",
  },

  claim: {
    tab: "Resgatar um segredo · Eccos",
    title: "Resgatar um segredo",
    intro: "Um agente criou isto para você. Pode ser mostrado uma única vez, aqui, e nunca mais.",
    reveal: "Mostrar",
    pending: "Mostrando…",
    value: "Seu segredo",
    storeNow: "Guarde agora. Ele não será mostrado de novo.",
    copy: { copy: "Copiar", copied: "Copiado", failed: "Falha ao copiar" },
    noToken: "Este link está incompleto. Abra o link completo que o agente passou.",
    gone: "Este segredo já foi resgatado ou expirou. Se não foi você, revogue-o no console e peça um novo ao agente.",
    cancelled: "Um segredo mais recente substituiu este. Peça ao agente o link mais recente.",
    writeFailed: "Nada mudou: o segredo anterior continua valendo. Peça ao agente um novo link.",
    tooMany: "Tentativas demais. Espere alguns minutos e tente de novo.",
    failed: "Não foi possível mostrar o segredo agora. Tente de novo.",
  },

  connected: {
    title: "Agentes conectados",
    description: "Os agentes que você conectou a este espaço de trabalho. Cada um age em seu nome, dentro das permissões que você deu.",
    howTo: "Para conectar um, como o Claude ou o ChatGPT, adicione a URL do servidor MCP.",
    guide: "Como conectar um agente",
    server: "Servidor MCP",
    copy: { copy: "Copiar", copied: "Copiado", failed: "Falha ao copiar" },
    empty: "Você não conectou nenhum agente a este espaço de trabalho.",
    connectedOn: (date) => `Conectado em ${date}`,
    elevatedUntil: (until) => `Ações sensíveis permitidas até ${until}`,
    end: "Encerrar ações sensíveis",
    revoke: "Revogar",
    revokeDialog: {
      title: "Revogar este agente?",
      body: "A próxima solicitação dele é recusada e ele não poderá mais renovar o acesso. Para usá-lo de novo, conecte-o de novo.",
      cancel: "Cancelar",
      confirm: "Revogar",
      revoking: "Revogando…",
    },
    failed: "Não foi possível alterar este agente agora. Tente de novo.",
  },
};
