import type { ReactNode } from "react";
import { plural } from "../../i18n/format";
import type { BillingCopy, Strong } from "./en";

const ORDINALS = ["primeiro", "segundo", "terceiro", "quarto", "quinto", "sexto", "sétimo", "oitavo", "nono", "décimo"];

export const pt: BillingCopy = {
  page: { title: "Cobrança", kicker: "Espaço de trabalho", notEnabled: "A cobrança não está ativada neste console." },

  panel: {
    title: "Cobrança",
    description: "O Eccos Cloud é cobrado por número conectado, nunca por mensagem.",
    status: "Status",
    openBilling: "Abrir cobrança",
    connectedNumbers: "Números conectados",
  },

  returned: {
    confirming: "A Creem ainda está confirmando o pagamento. Recarregue esta página em alguns segundos.",
    active: "Sua assinatura está ativa. Agora você já pode adicionar números.",
  },

  status: {
    setup: "Ainda sem assinatura",
    active: "Ativa",
    past_due: "Pagamento falhou, tentando de novo",
    cancelled: "Cancelada, ativa até o fim do período",
    paused: "Pausada",
    closed: "Sem assinatura ativa",
    separate: "Cobrado à parte",
    notNeeded: "Não precisa de assinatura",
  },

  payment: {
    paid: "Pago",
    pending: "Pendente",
    refunded: "Reembolsado",
    partialRefund: "Reembolso parcial",
    chargedBack: "Estornado",
    cancelled: "Cancelado",
    notPaid: "Não pago",
  },

  creemNote: "Abre a página segura da Creem, nossa parceira de pagamentos.",
  cardNote: "Você adiciona o cartão na página segura da Creem, nossa parceira de pagamentos.",
  redirectFailed: "Não foi possível abrir a cobrança. Tente de novo.",
  viewOnly: " · somente leitura",
  memberOnly: "Só proprietários e admins podem alterar a cobrança. Peça a um proprietário ou admin deste espaço de trabalho.",

  stages: {
    unconnected: {
      label: "Ainda não configurado",
      title: "Conecte seu primeiro número",
      body: "Seu primeiro número funciona sem assinatura. Você assina depois que uma mensagem passar por ele.",
    },
    notActivated: {
      label: "Ainda não configurado",
      title: "Seu número está conectado, mas nenhuma mensagem passou ainda",
      body: (deadline: string | null, strong: Strong): ReactNode[] => [
        "Conclua a configuração e envie ou receba uma mensagem pelo Eccos.",
        ...(deadline ? [" Se isso não acontecer até ", strong(deadline), ", o número é pausado até você assinar."] : []),
        " Concluir a configuração não exige cartão.",
      ],
      notes: ["Assinar agora é opcional.", "Você também pode fazer isso depois da primeira mensagem."],
    },
    window: {
      label: "Janela de configuração",
      title: "Seu número funciona. Assine para mantê-lo ativo.",
      body: (activated: string, ends: string, strong: Strong): ReactNode[] => [
        `Sua primeira mensagem passou em ${activated}. A janela de configuração termina em `,
        strong(ends),
        " e não pode ser estendida. Depois disso, os envios param e as mensagens não são repassadas à sua ferramenta até você assinar. Nada é apagado.",
      ],
    },
    earlyAccess: {
      label: "Acesso antecipado",
      title: (days: number) =>
        `O acesso antecipado termina em ${plural("pt", days, { one: `${days} dia`, other: `${days} dias` })}. Assine para continuar enviando.`,
      body: (date: string, strong: Strong): ReactNode[] => [
        "Em ",
        strong(date),
        " os envios param e as mensagens não são repassadas à sua ferramenta até você assinar. Nada é apagado.",
      ],
    },
    active: {
      label: "Ativa",
      titleManager: "Sua assinatura está ativa. Tudo está funcionando.",
      titleMember: "A assinatura está ativa. Tudo está funcionando.",
      body: (numbers: number, price: string, next: string | null) =>
        `${plural("pt", numbers, { one: `${numbers} número`, other: `${numbers} números` })}, ${price} por mês + IVA.${next ? ` Próxima cobrança em ${next}.` : ""}`,
    },
    pastDue: {
      label: "Pagamento falhou",
      title: "Seu último pagamento não foi concluído",
      body: (strong: Strong): ReactNode[] => [
        "Não conseguimos cobrar seu cartão. Vamos tentar de novo em alguns dias. ",
        strong("Nada está pausado: seus números continuam funcionando."),
        " Atualize o cartão para a próxima tentativa dar certo.",
      ],
      action: "Atualizar cartão",
    },
    cancelled: {
      label: "Cancelada",
      title: (ends: string | null) => (ends ? `Cancelada. Tudo funciona até ${ends}.` : "Cancelada. Tudo funciona até o fim do período."),
      body: (ends: string | null) =>
        `Até lá, nada muda. ${ends ? `Em ${ends}` : "Quando terminar"}, seus números são pausados: os envios param e as mensagens não são repassadas à sua ferramenta. As novas mensagens continuam sendo salvas e nada é apagado.`,
      action: "Manter minha assinatura",
      note: "Mudou de ideia? Você pode desfazer até pouco antes dessa data.",
    },
    paused: { label: "Pausada", title: "Seu número está pausado. Nada foi apagado." },
    closed: { label: "Sem assinatura", title: "Não há assinatura ativa. Nada foi apagado." },
    pausedBody: {
      windowEnded: (date: string) => `A janela de configuração terminou em ${date}.`,
      stopped: "Parado por enquanto:",
      stoppedBody: " o envio de mensagens e o repasse delas à sua ferramenta.",
      working: "Continua funcionando:",
      workingBody: " as novas mensagens são salvas, você pode ler tudo aqui e seu número continua registrado na Meta.",
      note: "Tudo volta a funcionar assim que você assinar.",
    },
    separate: {
      label: "Cobrado à parte",
      title: "Este espaço de trabalho não é cobrado aqui",
      body: "Quem paga é a organização que criou este espaço de trabalho. Você pode conectar números e usar tudo. Nesta página não há nada para pagar nem configurar.",
      question: "Dúvida sobre a fatura? Pergunte a quem convidou você.",
    },
  },

  actions: {
    finishSetup: "Concluir configuração",
    startSubscription: "Iniciar assinatura",
    startPrice: (price: string) => `Iniciar assinatura · ${price}/mês`,
    addNumber: "Adicionar um número",
  },

  timeLeft: (time: string) => `faltam ${time}`,
  daysLeft: (days: number) => `${plural("pt", days, { one: `falta ${days} dia`, other: `faltam ${days} dias` })}`,
  units: { day: "d", hour: "h", minute: "min" },
  at: "às",

  plan: {
    title: "Plano",
    descriptionSeparate: "Os números conectados a este espaço de trabalho.",
    description: "Você paga por cada número conectado. O Eccos nunca cobra por mensagem.",
    number: "Número",
    countedAs: "Conta como",
    perMonth: "Por mês",
    firstNumber: "Primeiro número",
    extraNumber: "Número extra",
    billedSeparately: "Cobrado à parte",
    included: "Incluído",
    totalPerMonth: "Total por mês",
    vat: "+ IVA",
    separateNote: "Adicionar um número não gera nenhuma cobrança nesta página.",
    secondNeedsSubscription: "Um segundo número precisa antes da assinatura.",
    firstCosts: (price: string) => `Seu primeiro número custa ${price} por mês.`,
    keeps: (numbers: number, next: string) =>
      `Adicionar ${ORDINALS[numbers] ? `um ${ORDINALS[numbers]} número` : "outro número"} mantém o preço em ${next} por mês.`,
    adds: (numbers: number, added: string, next: string) =>
      `Adicionar ${ORDINALS[numbers] ? `um ${ORDINALS[numbers]} número` : "outro número"} somaria ${added}, ficando em ${next} por mês.`,
    tierFive: (flat: string) => `A partir de seis números o preço para de crescer: ${flat} por mês até quinze.`,
    tierFifteen: (flat: string, next: string) => `Até quinze números ficam em ${flat} por mês; a partir de dezesseis são ${next} até cinquenta.`,
    tierFifty: (flat: string, each: string) => `Até cinquenta números ficam em ${flat} por mês; acima de cinquenta, cada um soma ${each}.`,
  },

  nextCharge: {
    title: "Próxima cobrança",
    cancelledDescription: "Você cancelou, então não haverá mais cobranças.",
    description: "Cobrada uma vez por mês, no mesmo dia.",
    retryingDescription: "Um pagamento que falhou é tentado de novo sozinho. Nada é pausado enquanto isso.",
    date: "Data",
    amount: "Valor",
    none: "Nenhuma",
    noneEnds: (date: string) => `Nenhuma. A assinatura termina em ${date}`,
    nothingMore: "Nada mais será cobrado",
    retryDate: "Tentamos de novo em alguns dias",
    onSecurePage: "Mostrado na página segura da Creem",
    plusVat: "mais IVA",
  },

  card: {
    title: "Cartão e faturas",
    nothingYet: "Ainda não há nada para mostrar.",
    appearOnSubscribe: "Aparecem aqui quando você assinar.",
    appearBody: " Você adiciona o cartão na página segura da Creem, nossa parceira de pagamentos. O Eccos nunca o vê nem o guarda.",
    memberDescription: "Reservado a proprietários e admins.",
    memberStrong: "Você não vê o cartão, as faturas nem a opção de cancelar.",
    memberBody: " Se precisar de uma fatura ou quiser mudar algo, peça a um proprietário ou admin.",
  },

  paymentMethod: {
    title: "Forma de pagamento",
    description: "O Eccos nunca vê nem guarda o número do seu cartão.",
    card: "Cartão",
    keptByCreem: "Seu cartão fica guardado pela Creem",
    update: "Atualizar cartão",
  },

  invoices: {
    title: "Faturas",
    description: "Uma fatura para cada pagamento, para o seu contador.",
    none: "Ainda não há pagamentos.",
    date: "Data",
    status: "Status",
    amount: "Valor",
    pdf: "Os PDFs ficam na página segura da Creem, nossa parceira de pagamentos. Lá você pode adicionar o nome da sua empresa e o número fiscal.",
    download: "Baixar faturas",
  },

  change: {
    description: "Proprietários e admins podem alterar a cobrança. Os outros membros só podem olhar.",
    priceTitle: "Mudanças de preço",
    title: "Alterar ou cancelar",
    follows: "O preço acompanha seus números sozinho.",
    followsBody: " Conecte um número e ele sobe. Remova um e ele desce a partir da próxima cobrança. Não há plano para escolher.",
    untilDate: (date: string) => `até ${date}`,
    untilEnd: "até o fim do período",
    ifYouCancel: "Se você cancelar",
    ifYouCancelBody: (until: string) =>
      `, tudo continua funcionando ${until}. Depois disso, seus números são pausados. Nada é apagado e você pode voltar quando quiser.`,
    cancel: "Cancelar assinatura",
  },

  afterPayment: {
    title: "Depois de assinar",
    description: "Suas mensagens guardadas esperam sua decisão.",
    strong: "Tudo volta a funcionar de uma vez.",
    before: " As mensagens guardadas nesse meio-tempo esperam então em ",
    link: "Números",
    after: ", e você escolhe se quer repassá-las. Se a sua ferramenta responde aos clientes sozinha, eles podem receber respostas atrasadas, por isso nada é enviado até você clicar.",
  },
};
