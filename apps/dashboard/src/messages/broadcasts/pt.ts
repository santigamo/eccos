import { formatNumber, plural } from "../../i18n/format";
import type { BroadcastsCopy } from "./en";

const n = (value: number) => formatNumber("pt", value);

export const pt: BroadcastsCopy = {
  locale: "pt",
  title: "Transmissões",
  detailTitle: "Transmissão",
  kicker: "Envios",
  guide: "Guia de transmissões",
  newBroadcast: "Nova transmissão",
  back: "← Transmissões",

  states: {
    sending: "enviando",
    completed: "concluída",
    cancelled: "cancelada",
    halted: "interrompida",
    paused: "em pausa",
    queued: "na fila",
    sent: "enviado",
    failed: "falhou",
    unknown: "desconhecido",
    unknownOutcome: "resultado desconhecido",
  },
  waiting: (count: number) => `${n(count)} aguardando`,
  block: {
    paused: "Os envios estão em pausa neste espaço de trabalho, então não é possível iniciar uma transmissão.",
    setup: "As transmissões começam pelo console quando este espaço de trabalho tem uma assinatura.",
  },

  list: {
    columns: {
      broadcast: "Transmissão",
      created: "Criada",
      state: "Estado",
      recipients: "Destinatários",
      sent: "Enviados",
      delivered: "Entregues",
      read: "Lidos",
      failed: "Falhas",
      phone: "Telefone",
    },
    unknownCount: (count: number) => `${n(count)} desconhecidos`,
    intro: "Um modelo aprovado para até 10.000 pessoas. O Eccos controla o ritmo dos envios e mostra aqui cada destinatário.",
    noMore: { label: "NÃO HÁ MAIS TRANSMISSÕES", description: "Não há transmissões mais antigas.", back: "Voltar às mais recentes" },
    firstRun: {
      label: "Ainda não há transmissões",
      title: "Envie um modelo para toda a sua lista",
      lede: "Traga uma lista de até 10.000 pessoas e o Eccos envia a cada uma a sua própria mensagem: uma oferta, um pedido pronto, uma mudança de horário.",
      doorSentence: "O seu sistema envia o modelo e a lista em uma única requisição.",
      hint: "Cole uma lista ou envie um CSV. Você precisa de um modelo aprovado pela Meta.",
      fullRequest: "A requisição completa · um destinatário mostrado",
      footnote:
        "Uma transmissão começa assim que o Eccos aceita a requisição. Você pode cancelá-la aqui enquanto ela roda; as mensagens já enviadas não podem ser recolhidas.",
    },
    example: {
      listTitle: "Sua lista",
      listNote: "O seu sistema envia a lista em uma única requisição.",
      headers: ["telefone", "nome", "retirada"],
      rows: [
        ["+34 600 111 222", "Ana", "sexta"],
        ["+34 600 333 444", "Luis", "sábado"],
      ],
      more: (count: number) => `… mais ${n(count)} linhas`,
      messageTitle: "Uma mensagem por linha",
      messageNote: "Cada pessoa recebe o modelo com os próprios dados.",
      business: "Sua empresa",
      body: "Olá {{1}}, seu pedido está pronto. Retire na {{2}}.",
      values: { 1: "Ana", 2: "sexta" },
      reportTitle: "O relatório",
      reportNote: "Quem recebeu, quem leu e quem falhou, e por quê.",
      report: [
        ["Destinatários", n(2431)],
        ["Enviados", n(1170)],
        ["Entregues", n(1102)],
      ],
      reportRead: `${n(640)} lidos · ${n(1241)} na fila ·`,
      reportFailed: `${n(20)} falharam`,
    },
  },

  detail: {
    cancel: "Cancelar transmissão",
    filterLabel: "Filtrar destinatários por estado",
    allRecipients: "todos os destinatários",
    columns: { seq: "N.º", to: "Para", state: "Estado", attempts: "Tentativas", message: "Mensagem", error: "Erro" },
    recipients: "Destinatários",
    first: "Primeira",
    noMatches: { label: "SEM RESULTADOS", description: "Nenhum destinatário corresponde a esta visão.", clear: "Limpar filtro" },
    noRecipients: { label: "SEM DESTINATÁRIOS", description: "Esta transmissão não tem destinatários." },
    notFound: {
      label: "TRANSMISSÃO NÃO ENCONTRADA",
      description: "Ela pode pertencer a outro espaço de trabalho ou ter sido removida pelo prazo de retenção do conteúdo.",
      back: "Voltar às transmissões",
    },
    stopped: (reason: string | null) => `Interrompida: ${reason ?? "o gateway interrompeu esta transmissão"}`,
    pausedNote: (queued: number) =>
      `Os envios estão em pausa neste espaço de trabalho. Os ${n(queued)} destinatários na fila aguardam; nada se perde. A transmissão continua sozinha quando a assinatura estiver ativa.`,
    totals: "Totais da transmissão",
    countsAria: "destinatários por estado",
    recipientsKicker: "Destinatários",
    noDuplicates: "sem duplicados",
    duplicatesSkipped: (count: number) =>
      `${n(count)} ${plural("pt", count, { one: "duplicado ignorado", other: "duplicados ignorados" })}`,
    sentKicker: "Enviados",
    sentCaption: "Eccos → Meta aceito",
    deliveredKicker: "Entregues",
    deliveredCaption: (read: number, failed: number) => `${n(read)} lidos · ${n(failed)} falharam após o envio`,
    created: "Criada",
    paced: (perMinute: number) => `em um ritmo de até ${n(perMinute)} por minuto`,
    finished: "concluída",
    phone: "telefone",
    id: "id",
  },

  cancelDialog: {
    title: "Cancelar esta transmissão?",
    keep: "Continuar enviando",
    confirm: "Cancelar transmissão",
    busy: "Cancelando…",
    confirmCopy: (queued: number, sending: number, sent: number) =>
      `Os ${n(queued)} destinatários na fila não receberão a mensagem.${sending > 0 ? ` Os ${n(sending)} que estão sendo enviados agora ainda podem sair.` : ""} Os ${n(sent)} já enviados continuam enviados. Uma transmissão cancelada não pode ser retomada.`,
    tooLate: "Tarde demais para cancelar",
    alreadyEnded: (state: string) => `Ela já terminou: ${state}.`,
  },

  compose: {
    title: "Nova transmissão",
    reviewTitle: "Revisar transmissão",
    back: "Transmissões",
    edit: "Editar",
    broadcastsLink: "Transmissões ↗",
    preview: "Prévia",
    business: "Sua empresa",
    messageTitle: "Mensagem",
    messageNote: "Um modelo aprovado, enviado a todos da lista.",
    recipientsTitle: "Destinatários",
    recipientsNote: (max: number) => `Uma linha por pessoa. Até ${n(max)} linhas.`,
    nothingSent: "Nada é enviado até você confirmar na próxima etapa.",
    cancel: "Cancelar",
    review: "Revisar transmissão",
    templatesUnreadable: "O Eccos não conseguiu ler os seus modelos na Meta. Recarregue a página para tentar de novo.",
    discard: {
      title: "Descartar esta transmissão?",
      submitting: "Esta transmissão ainda está sendo iniciada. Sair agora perde a resposta do Eccos; ela pode já estar em andamento.",
      idle: "Nada foi enviado. A lista não é salva em lugar nenhum.",
    },
    started: (count: number) => `Transmissão iniciada · ${n(count)} ${plural("pt", count, { one: "destinatário", other: "destinatários" })}`,
    noTemplates: "Uma transmissão precisa de um modelo aprovado pela Meta. Você ainda não tem nenhum.",
    newTemplate: "Novo modelo",
    template: "Modelo",
    chooseTemplate: "Escolha um modelo",
    notAvailable: "Indisponíveis aqui",
    openTemplate: "Abrir modelo ↗",
    onlyApproved: "Só aparecem os modelos aprovados pela Meta.",
    others: (count: number) => ` ${count === 1 ? "Outro está" : `Outros ${count} estão`} em análise ou foram rejeitados.`,
    quality: (quality: string) =>
      `A Meta avalia a qualidade deste modelo como ${quality}. Enviá-lo a uma lista pode fazer com que seja pausado, o que interrompe a transmissão.`,
    from: "De",
    name: "Nome",
    namePlaceholder: "Retiradas de sexta",
    nameNote: "Opcional. Só a sua equipe vê.",
    header: {
      image: {
        label: "cabeçalho de imagem",
        aria: "link do cabeçalho de imagem",
        note: "Um link público para a imagem. A Meta a baixa ao enviar cada mensagem. Todos recebem a mesma.",
      },
      video: {
        label: "cabeçalho de vídeo",
        aria: "link do cabeçalho de vídeo",
        note: "Um link público para o vídeo. A Meta o baixa ao enviar cada mensagem. Todos recebem o mesmo.",
      },
      document: {
        label: "cabeçalho de documento",
        aria: "link do cabeçalho de documento",
        note: "Um link público para o documento. A Meta o baixa ao enviar cada mensagem. Todos recebem o mesmo.",
      },
    },
    note: {
      noSender: "Esta conta do WhatsApp Business ainda não tem um número de telefone para enviar.",
      chooseTemplateAndList: "Escolha um modelo e adicione a sua lista.",
      chooseTemplate: "Escolha um modelo para continuar.",
      addList: "Adicione a sua lista para continuar.",
      tooManyRows: (rows: number, max: number) =>
        `Esta lista tem ${n(rows)} linhas. Uma transmissão comporta até ${n(max)}: divida em duas.`,
      choosePhoneColumn: "Escolha a coluna que contém os números de telefone.",
      chooseColumn: (label: string) => `Escolha uma coluna para ${label}.`,
      addHeaderLink: {
        image: "Adicione o link da imagem do cabeçalho.",
        video: "Adicione o link do vídeo do cabeçalho.",
        document: "Adicione o link do documento do cabeçalho.",
      },
      nothingSendable: "Nenhuma linha desta lista pode ser enviada. Confira a coluna do telefone.",
      tooLarge: "Esta lista é grande demais para ser enviada como uma única transmissão. Divida em duas.",
      willSend: (sendable: number, total: number, time: string) =>
        `${n(sendable)} de ${n(total)} linhas serão enviadas, em cerca de ${time}.`,
      tick: "Marque a caixa de consentimento para enviar.",
    },
    minutes: (minutes: number) => `${minutes} min`,
    hoursMinutes: (hours: number, minutes: number) => `${hours} h${minutes ? ` ${minutes} min` : ""}`,
    actions: {
      send: (count: number) => `Enviar para ${n(count)} ${plural("pt", count, { one: "destinatário", other: "destinatários" })}`,
      starting: "Iniciando…",
      test: "Enviar um teste antes",
    },
    rowNoun: "Linha",
    recipientNoun: "Destinatário",
    previewOf: (noun: string, index: number, total: number) => `Prévia · ${noun} ${n(index)} de ${n(total)}`,
    previewBare: "Prévia",
    step: {
      Row: { previous: "Linha anterior", next: "Próxima linha" },
      Recipient: { previous: "Destinatário anterior", next: "Próximo destinatário" },
    },
    to: "Para",
  },

  failure: {
    nothingSent: "Nada foi enviado.",
    invalidRecipients: (refused: number, capped: boolean) =>
      `O Eccos recusou ${capped ? "pelo menos 100" : n(refused)} linhas desta lista. Nada foi enviado.`,
    invalidRequest: "Não foi possível montar a transmissão. Nada foi enviado.",
    accountSuspended: "O Eccos suspendeu este espaço de trabalho. Nada foi enviado.",
    wabaSuspended: "O Eccos suspendeu esta conta do WhatsApp Business. Nada foi enviado.",
    bulkPaused: (reason: string | null) =>
      reason === "meta_368"
        ? "A Meta bloqueou temporariamente esta conta por violar as políticas dela, então as transmissões estão pausadas até o suporte do Eccos liberar. Nada foi enviado."
        : "A Meta classifica um dos números desta conta com qualidade baixa, então as transmissões estão pausadas até ela se recuperar. Mensagens para uma pessoa continuam sendo enviadas. Nada foi enviado.",
    relayOnly: "Este espaço de trabalho não guarda o conteúdo das mensagens, então não pode enviar transmissões. Nada foi enviado.",
    subscriptionRequired: "Os envios estão em pausa neste espaço de trabalho. Nada foi enviado.",
    setupWindow: "As transmissões começam pelo console quando este espaço de trabalho tem uma assinatura. Nada foi enviado.",
    noPhone: (sender: string) => `${sender} não está mais conectado a esta conta. Nada foi enviado.`,
    tooManyRunning: (max: number) =>
      `Já há ${n(max)} transmissões em andamento nesta conta do WhatsApp Business. Espere uma terminar ou cancele alguma. A sua lista continua aqui.`,
    tooLarge: "Esta lista é grande demais para ser enviada como uma única transmissão. Divida em duas.",
    templateNotApproved: (template: string, status: string | null) =>
      `${template} não está mais aprovado: a Meta agora o mostra como ${status ?? "não aprovado"}. Nada foi enviado.`,
    templateNotFound: (template: string) => `${template} não existe mais na Meta. Nada foi enviado.`,
    templateUnsupported: (template: string) => `${template} tem partes que o console não consegue enviar. Nada foi enviado.`,
    parameterMismatch: "As variáveis deste modelo mudaram desde que você abriu a página. Nada foi enviado.",
    keyReused:
      "Esta revisão já foi usada em outra transmissão. Confira em Transmissões e depois edite a lista para começar uma nova.",
    templatesUnreachable: "O Eccos não conseguiu verificar o modelo na Meta. Nada foi enviado.",
    earlierAttempt: "Uma tentativa anterior pode ter começado. Confira em Transmissões antes de enviar de novo.",
    noAnswer: "O Eccos não respondeu. Tentar de novo é seguro: não vai iniciar uma segunda transmissão.",
    actions: {
      edit: "Voltar a editar",
      retry: "Tentar de novo",
      reload: "Recarregar o modelo",
      numbers: "Abrir Números",
      broadcasts: "Ver transmissões ↗",
      template: "Abrir modelo ↗",
    },
  },

  review: {
    summary: "Resumo da transmissão",
    recipients: "Destinatários",
    ofRows: (total: number) => `das ${n(total)} linhas da sua lista`,
    skipped: "Ignoradas",
    everyRow: "todas as linhas serão enviadas",
    reasons: {
      duplicate: (count: number) => `${n(count)} ${plural("pt", count, { one: "duplicada", other: "duplicadas" })}`,
      invalid: (count: number) => `${n(count)} ${plural("pt", count, { one: "número inválido", other: "números inválidos" })}`,
      missing: (count: number) => `${n(count)} ${plural("pt", count, { one: "valor ausente", other: "valores ausentes" })}`,
      too_long: (count: number) => `${n(count)} ${plural("pt", count, { one: "valor longo demais", other: "valores longos demais" })}`,
    },
    downloadCsv: "Baixar CSV",
    estimated: "Tempo estimado",
    pace: (perMinute: number, doneAt: string) =>
      `a ${n(perMinute)} por minuto · termina por volta das ${doneAt}, mais tarde se a Meta desacelerar`,
    whatWillBeSent: "O que será enviado",
    rows: { name: "Nome", template: "Modelo", from: "De", starts: "Início", values: "Valores", limit: "Limite da Meta", cost: "Custo" },
    asSoon: "Assim que você confirmar",
    cannotRecall: "As mensagens enviadas não podem ser recolhidas. Você pode cancelar o restante enquanto ela roda.",
    tooManyRunning: (running: number) =>
      `Já há ${n(running)} transmissões em andamento nesta conta do WhatsApp Business, o máximo ao mesmo tempo: esta será recusada até que uma termine.`,
    cleaned: (count: number) =>
      `${n(count)} ${plural("pt", count, { one: "célula tem", other: "células têm" })} quebras de linha, tabulações ou longas sequências de espaços, que a Meta recusa: eles são enviados como um único espaço.`,
    limit: "A Meta limita para quantas pessoas uma empresa pode escrever em 24 horas. O que passar do limite ela recusa, e aqui aparece como falha.",
    limitLink: "Confira o seu limite no Gerenciador do WhatsApp",
    cost: "O Eccos não cobra nada por mensagem. A Meta cobra cada mensagem entregue na sua conta do WhatsApp Business.",
    costLink: "Preços da Meta",
    consent: {
      title: "Consentimento",
      note: "Pedido porque este é um modelo de marketing.",
      policy:
        "A Meta só permite mensagens de marketing a pessoas que aceitaram recebê-las. Bloqueios e denúncias reduzem a classificação de qualidade deste número e podem pausar o modelo.",
      optOut: "O Eccos não guarda lista de quem pediu para sair: antes de enviar, retire quem pediu para você parar.",
      label: "Todas as pessoas desta lista aceitaram receber mensagens nossas pelo WhatsApp.",
    },
  },

  input: {
    paste: "Cole linhas do Excel ou do Google Planilhas, ou digite um número de telefone por linha.",
    placeholder: "+34 600 111 222\tAna\tsexta\n+34 600 333 444\tLuis\tsábado",
    chooseFile: "Escolher um arquivo CSV",
    orDrop: "ou solte-o na caixa.",
    useRows: "Usar estas linhas",
    example: "Baixar um arquivo de exemplo para este modelo",
    staysHere: "A sua lista fica nesta aba do navegador até você enviá-la.",
    refusals: {
      spreadsheet:
        "Este é um arquivo de planilha, que o console não consegue ler. Copie as células e cole aqui, ou exporte a planilha como CSV.",
      tooLarge: (megabytes: number) =>
        `Este arquivo tem ${megabytes} MB. Uma lista de 10.000 linhas costuma ter menos de 1 MB. Confira se é o arquivo certo.`,
      tooManyRows: (rows: number, max: number) =>
        `Esta lista tem ${n(rows)} linhas. Uma transmissão comporta até ${n(max)}. Divida em dois arquivos e envie duas transmissões.`,
      unclosedQuote: (line: number) =>
        `Uma aspa aberta na linha ${n(line)} não fecha até o fim da linha, então as linhas se misturariam e uma pessoa poderia receber os dados de outra. Corrija essa linha e tente de novo.`,
      empty: "O console não conseguiu ler nenhuma linha.",
    },
  },

  mapping: {
    pastedList: "Lista colada",
    rowsColumns: (rows: number, columns: number) =>
      `${n(rows)} ${plural("pt", rows, { one: "linha", other: "linhas" })} · ${n(columns)} ${plural("pt", columns, { one: "coluna", other: "colunas" })}`,
    header: "A primeira linha é um cabeçalho",
    replace: "Substituir",
    headings: ["O que o modelo precisa", "Coluna da sua lista", "A linha 1 diz"],
    phoneNumber: "Número de telefone",
    columnFor: (label: string) => `Coluna para ${label}`,
    empty: "(vazia)",
    chooseColumn: "Escolha uma coluna",
    sameText: "O mesmo texto para todos",
    example: (value: string) => `ex.: ${value}`,
    textFor: (label: string) => `Texto para ${label}`,
    noCode: (count: number) => `${n(count)} ${plural("pt", count, { one: "número não tem", other: "números não têm" })} código do país`,
    takes: (count: number, country: string) =>
      `${n(count)} ${plural("pt", count, { one: "usa", other: "usam" })} o código de ${country}; os demais não são números válidos de ${country} e são ignorados. Um código errado escreve para um desconhecido no exterior.`,
    chooseCountry: "Escolha o país deles, ou serão ignorados. Um código errado escreve para um desconhecido no exterior.",
    add: "Adicionar",
    countryCode: "Código do país",
    choose: "Escolher",
    decimals: (count: number) =>
      `${n(count)} ${plural("pt", count, { one: "número termina", other: "números terminam" })} em .00, que uma planilha acrescenta a uma coluna numérica: lidos sem isso. Na próxima vez, formate a coluna como texto.`,
    emptyRows: (count: number) => `${n(count)} ${plural("pt", count, { one: "linha não tem", other: "linhas não têm" })}`,
    emptyNote: "A Meta recusa uma mensagem com valor vazio.",
    textForEmpty: (label: string) => `Texto para ${label} vazio`,
    textPlaceholder: "Texto",
    whenEmpty: (label: string) => `Quando ${label} está vazio`,
    useText: "Usar este texto",
    skipRow: "Ignorar a linha",
  },

  table: {
    all: "Todas",
    willSend: "Serão enviadas",
    skipped: "Ignoradas",
    rowsByState: "Linhas por estado",
    fifth: "Mais de um quinto desta lista não será enviado. Confira a coluna do telefone e o código do país.",
    downloadSkipped: (count: number) =>
      `Baixar ${plural("pt", count, { one: "a linha ignorada", other: `as ${n(count)} linhas ignoradas` })} (CSV)`,
    row: "Linha",
    to: "Para",
    check: "Verificação",
    empty: "vazio",
    inPreview: "Na prévia",
    noRows: "Nenhuma linha nesta visão.",
    range: (from: number, to: number, total: number) => `Linhas ${n(from)}–${n(to)} de ${n(total)}. Clique em uma linha para ver a mensagem dela.`,
    previous: "Linhas anteriores",
    next: "Próximas linhas",
    previewRow: (row: number) => `Ver a linha ${row} na prévia`,
    tags: {
      duplicate: "duplicada",
      invalid: "número inválido",
      missing: "valor ausente",
      too_long: "longo demais",
    },
  },

  row: {
    missing: (label: string) => `sem valor para ${label}`,
    tooLongValue: "um valor tem mais de 1.024 caracteres",
    tooBig: "os valores juntos passam de 8 KB",
    duplicate: (row: number) => `mesmo número da linha ${row}`,
  },
  csv: { column: (index: number) => `coluna ${index}`, reason: "motivo", missingValue: "valor ausente" },

  phone: {
    problems: {
      excel: "O Excel reescreveu",
      letters: "letras no número",
      too_short: "curto demais",
      too_long: "longo demais",
      invalid: "número inválido",
      no_phone: "sem número de telefone",
      no_code: "sem código do país",
      ambiguous: "sem código do país",
    },
    excel: (raw: string) => `O Excel transformou este número em ${raw}. Formate a coluna como texto e exporte de novo.`,
    noPhone: "Sem número de telefone",
    notValidFor: (where: string) => `Não é um número válido de ${where}`,
    notAPhone: "Não é um número de telefone",
    ambiguous: "Sem código do país, e também pode ser um número de outro país. Escreva-o com o código +.",
    noCodeCountry: (country: string) => `Sem código do país, e não é um número válido de ${country}`,
    noCodeNone: "Sem código do país, e nenhum país escolhido para números sem código",
  },

  buttonLink: (index: number) => `Link do botão ${index}`,
};
