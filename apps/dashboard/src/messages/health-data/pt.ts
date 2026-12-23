import type { HealthDataCopy } from "./en";

export const pt: HealthDataCopy = {
  title: "Dados de saúde",
  question: "Este espaço de trabalho trata dados de saúde com regularidade?",
  notRegular: "Uma única mensagem que alguém envia por conta própria não conta como regular.",

  notice: {
    reason: "Um dos seus números está na categoria de saúde do WhatsApp.",
    action: "Responder em Configurações",
    dismiss: "Dispensar",
  },

  panel: {
    description: "Diga ao Eccos se você trata dados de saúde com regularidade, como uma clínica. Isso limita por quanto tempo as conversas são guardadas.",
    unanswered: "Sem resposta",
    yes: "Sim",
    no: "Não",
    answeredOn: (date: string) => `Respondido em ${date}.`,
    whileYes: "As conversas são guardadas por no máximo 90 dias. Mudar para não remove esse limite e mantém o prazo do histórico como está.",
    ownerOnly: "Só um proprietário deste espaço de trabalho pode responder.",
    answerYes: "Sim, com regularidade",
    answerNo: "Não",
    changeToYes: "Mudar para sim",
    changeToNo: "Mudar para não",
    saving: "Salvando…",
    failed: "Não foi possível confirmar a resposta. Tente de novo.",
  },

  dialog: {
    title: "Este espaço de trabalho trata dados de saúde com regularidade",
    limit: "O Eccos vai guardar as conversas dele por no máximo 90 dias.",
    twoFactor: "Peça a todos os membros que ativem a verificação em duas etapas. Em Configurações você vê quem ainda não ativou.",
    disclaimer: "O Eccos não foi projetado nem certificado para dados de saúde; consulte o seu assessor.",
    recommended: (window: string) => `${window} (recomendado)`,
    forGood: "Eles são apagados para sempre.",
    cancel: "Cancelar",
    confirm: "Responder que sim",
    confirmDelete: "Responder que sim e apagar o histórico anterior",
  },

  members: {
    title: "Membros sem verificação em duas etapas",
    none: "Todos os membros ativaram a verificação em duas etapas.",
    unreadable: "Não foi possível ler quais membros têm a verificação em duas etapas.",
  },

  limit: {
    window: "Este espaço de trabalho trata dados de saúde, então as conversas são guardadas por no máximo 90 dias.",
    answer: "Agora as conversas são guardadas por mais de 90 dias. Escolha um prazo e responda de novo.",
    storage:
      "Este espaço de trabalho trata dados de saúde, então as conversas são guardadas por no máximo 90 dias. Escolha antes um prazo de 90 dias ou menos em Histórico de conversas.",
  },
};
