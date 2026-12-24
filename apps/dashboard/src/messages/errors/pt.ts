import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

const CREDIT_LINE: ErrorCopy["meta"]["codes"]["10"] = {
  title: "Envios indisponíveis para este número",
  detail:
    "A Meta não permite enviar deste número, geralmente porque a forma de pagamento de um provedor anterior continua vinculada.",
  action: { label: "Números: Como resolver", to: "numbers" },
};

const WINDOW_CLOSED: ErrorCopy["send"]["window_closed"] = {
  title: "Fora da janela de 24 horas",
  detail:
    "Já se passaram mais de 24 horas desde a última mensagem do cliente, então só é possível enviar um modelo aprovado.",
};

const TEMPLATE_NOT_FOUND: ErrorCopy["send"]["template_not_found"] = {
  title: "Modelo indisponível",
  detail:
    "O modelo não tem uma versão aprovada neste idioma.",
  action: { label: "Ir para Modelos", to: "templates" },
};

export const pt: ErrorCopy = {
  failure: {
    unauthenticated: {
      title: "Sessão encerrada",
      detail:
        "Esta sessão não está mais conectada. Entre de novo para continuar.",
    },
    unreachable: { title: "Não foi possível acessar o gateway" },
    forbidden: {
      "no-organization": {
        title: "Ainda sem espaço de trabalho",
        detail:
          "Esta conta não pertence a nenhum espaço de trabalho. Crie um para conectar um número de WhatsApp, ou peça a um admin que convide você para o dele.",
      },
      "select-organization": {
        title: "Escolha um espaço de trabalho",
        detail:
          "Você faz parte de mais de um espaço de trabalho e nenhum foi escolhido nesta sessão. Escolha aquele em que quer trabalhar.",
      },
      "not-a-member": {
        title: "Não é o seu espaço de trabalho",
        detail:
          "Esta sessão não é membro do espaço de trabalho que pediu. Entre com a conta que pertence a ele, ou peça um convite a um admin.",
      },
      "missing-permission": {
        title: "Não disponível para a sua função",
        detail:
          "A sua função neste espaço de trabalho não permite isso. Peça a um proprietário ou admin que a amplie.",
      },
      "reauth-required": {
        title: "Confirme que é você",
        detail:
          "Esta ação pede o seu código de verificação de novo. Tente mais uma vez e confirme quando for pedido.",
      },
      "workspace-changed": {
        title: "Espaço de trabalho alterado",
        detail:
          "Você trocou de espaço de trabalho em outra aba. Recarregue esta página.",
      },
      other: { title: "Não permitido" },
    },
  },

  readiness: {
    "no-public-origin":
      "Este gateway ainda não está pronto para conectar: ele não tem um endereço público. Fale com quem o administra.",
    "account-inactive":
      "A conta deste espaço de trabalho não está ativa, então não é possível conectar números.",
  },

  connect: {
    failures: {
      state:
        "A tentativa de conexão expirou antes de a Meta responder. Comece de novo.",
      denied:
        "A Meta encerrou a conexão antes de adicionar um número. Nada mudou aqui.",
      owned:
        "Essa conta do WhatsApp Business já está conectada a outro espaço de trabalho do Eccos. Nada foi adicionado aqui. Se ela é da sua empresa, peça a um admin desse espaço que convide você.",
      no_waba:
        "Esse login da Meta ainda não tem uma conta do WhatsApp Business. Crie uma e conecte de novo.",
      subscription_required:
        "Este espaço de trabalho não pode adicionar números novos, então os novos ficaram de fora.",
      failed: "Não foi possível concluir a conexão. Tente de novo.",
    },
    subscriptionRequired:
      "Para adicionar um número novo é preciso uma assinatura ativa, então os novos ficaram de fora.",
    openBilling: "Abrir cobrança",
    skipped: (count: number) =>
      plural("pt", count, {
        one: `${count} conta do WhatsApp Business foi ignorada: ela já está conectada a outro espaço de trabalho do Eccos.`,
        other: `${count} contas do WhatsApp Business foram ignoradas: elas já estão conectadas a outro espaço de trabalho do Eccos.`,
      }),
    ownedByYourWorkspace: (name: string) =>
      `Essa conta do WhatsApp Business já está conectada ao seu espaço de trabalho "${name}". Nada foi adicionado aqui. Abra esse espaço para usar o número.`,
    cancelled:
      "A janela da Meta foi fechada antes de conectar um número. Nada mudou. Comece de novo quando quiser.",
    cancelledAtQr:
      "A janela da Meta foi fechada na etapa do código QR. Nada mudou. Se a Meta disse que o número não tem atividade, use-o no app WhatsApp Business por cerca de uma semana e tente de novo.",
    popupBlocked: (host: string) =>
      `Seu navegador bloqueou a janela da Meta. Clique no ícone de pop-up bloqueado à direita da barra de endereço (ou abra o cadeado e depois Configurações do site), permita pop-ups para ${host} e clique de novo.`,
    popupHint: (host: string) =>
      `Não está vendo a janela da Meta? Ela pode estar atrás desta. Se nada abriu, permita pop-ups para ${host} e comece de novo.`,
    notPrepared:
      "Não foi possível preparar a conexão. Feche a janela da Meta e comece de novo.",
    closeAndRetry: "Feche a janela da Meta e tente de novo.",
    sdkRequired:
      "Para conectar um número que já está no app WhatsApp Business é preciso o script da Meta, que não carregou. Verifique se há um bloqueador ou uma extensão e tente de novo. Não use a outra opção: ela tiraria o número do app.",
    unexpected: (detail: string) =>
      `Algo deu errado (${detail}). Tente de novo.`,
  },

  send: {
    subscription_required: {
      title: "Envios pausados",
      detail:
        "Este espaço de trabalho não tem uma assinatura ativa e a mensagem não foi enviada.",
      action: { label: "Reativar a assinatura", to: "billing" },
    },
    account_suspended: {
      title: "Espaço de trabalho suspenso",
      detail: "O Eccos suspendeu este espaço de trabalho e a mensagem não foi enviada.",
      action: { label: "Falar com o suporte", to: "support" },
    },
    waba_suspended: {
      title: "Conta do WhatsApp Business suspensa",
      detail:
        "O Eccos suspendeu esta conta do WhatsApp Business e a mensagem não foi enviada. As outras contas do espaço de trabalho não são afetadas.",
      action: { label: "Falar com o suporte", to: "support" },
    },
    rate_limited: {
      title: "Limite de envios atingido",
      detail:
        "O espaço de trabalho atingiu o limite de envios, compartilhado com a API. A mensagem não foi enviada; tente novamente em alguns minutos.",
    },
    no_phone: {
      title: "Número indisponível",
      detail:
        "Este número não está mais registrado na conta do WhatsApp Business. Recarregue a página e selecione outro número.",
      action: { label: "Ir para Números", to: "numbers" },
    },
    recipient_not_allowlisted: {
      title: "Destinatário não autorizado",
      detail:
        "Os números de teste da Meta só enviam para destinatários autorizados. Você pode adicioná-lo em WhatsApp > Configuração da API.",
      action: { label: "Abrir o App Dashboard", to: "meta-apps" },
    },
    template_not_found: TEMPLATE_NOT_FOUND,
    in_progress: {
      title: "Envio pendente de confirmação",
      detail:
        "Uma tentativa anterior deste envio não foi confirmada e a mensagem pode já ter sido enviada. Confira a conversa antes de reenviá-la.",
    },
    unknown: {
      title: "Envio pendente de confirmação",
      detail:
        "A Meta não confirmou o envio e a mensagem pode já ter sido enviada. Confira a conversa antes de reenviá-la.",
    },
    key_reused: {
      title: "Envio duplicado",
      detail:
        "Este envio já foi usado para outra mensagem. Recarregue a página e envie de novo.",
    },
    parameter_mismatch: {
      title: "Parâmetros do modelo incorretos",
      detail:
        "Os valores enviados não correspondem ao modelo aprovado, que pode ter mudado. Recarregue a página e envie de novo.",
      action: { label: "Ir para Modelos", to: "templates" },
    },
    window_closed: WINDOW_CLOSED,
    graph: {
      title: "Não foi possível enviar a mensagem",
      detail:
        "A Meta não informou o motivo. Se o problema continuar, entre em contato com o suporte do Eccos.",
      action: { label: "Falar com o suporte", to: "support" },
    },
  },

  createTemplate: {
    name_taken: {
      title: "Nome já em uso",
      detail:
        "Já existe um modelo com este nome neste idioma. Escolha outro nome ou gerencie o existente no Gerenciador do WhatsApp.",
    },
    invalid: {
      title: "A Meta recusou o modelo",
      detail:
        "Algo no nome, no idioma ou no corpo não atende às regras de formato da Meta.",
    },
    rate_limited: {
      title: "Limite de criação atingido",
      detail:
        "A Meta está limitando a criação de modelos desta conta. Aguarde alguns minutos e tente de novo.",
    },
    sample_unavailable: {
      title: "Carregue de novo o arquivo do cabeçalho",
      detail: "A Meta não devolveu a amostra que este modelo usa. Escolha o arquivo de novo no cabeçalho e envie.",
    },
    graph: {
      title: "A Meta recusou o modelo",
      detail: "A Meta recusou o modelo sem dizer por quê.",
    },
  },

  editTemplate: {
    not_found: {
      title: "Modelo não encontrado",
      detail:
        "Esta tradução não está mais nesta conta do WhatsApp Business. Recarregue a lista e tente de novo.",
    },
    invalid: {
      title: "A Meta recusou a edição",
      detail:
        "Ou o conteúdo não atende às regras de formato da Meta, ou o modelo não pode ser editado agora. Só modelos aprovados, rejeitados ou pausados podem ser editados.",
    },
    rate_limited: {
      title: "Muitas solicitações",
      detail:
        "A Meta está limitando as alterações de modelos desta conta. Aguarde alguns minutos e tente de novo.",
    },
    sample_unavailable: {
      title: "Carregue de novo o arquivo do cabeçalho",
      detail: "A Meta não devolveu a amostra que este modelo usa. Escolha o arquivo de novo no cabeçalho e envie.",
    },
    graph: {
      title: "A Meta recusou a edição",
      detail: "A Meta recusou a edição sem dizer por quê.",
    },
  },

  tokenConnect: {
    foreign_app: {
      title: "Outro app emitiu este token",
      detail:
        "A Meta só deixa um app inspecionar os tokens que ele mesmo emitiu, e este veio de outro app. Para conectar um número que pertence à sua empresa, use Conectar com a Meta na página Números.",
    },
    invalid_token: {
      title: "A Meta não aceita mais este token",
      detail:
        "Ele expirou ou foi revogado. O token de teste do App Dashboard dura cerca de um dia: copie um novo e cole aqui.",
    },
    no_waba: {
      title: "Nenhuma conta do WhatsApp informada",
      detail:
        "A Meta não disse a qual conta do WhatsApp Business este token dá acesso. Nada foi vinculado. Informe o id da conta e a Meta será consultada se este token consegue lê-la.",
    },
    no_access: {
      title: "Este token não consegue ler essa conta",
      detail: (metaSaid: string | null) =>
        `A Meta não deixou este token ler a conta do WhatsApp Business que você informou. Confira o id e se a conta está atribuída ao usuário do sistema do token com permissões do WhatsApp.${metaSaid ? ` A Meta disse: ${metaSaid}` : ""}`,
    },
    no_phone: {
      title: "Nenhum número nessa conta",
      detail:
        "A Meta deixou este token ler a conta do WhatsApp Business que você informou, mas ela não tem nenhum número de telefone. Adicione um no Gerenciador do WhatsApp e vincule de novo.",
    },
    multiple: {
      title: "Mais de uma conta",
      detail:
        "Este token dá acesso a várias contas do WhatsApp Business. Escolha a que quer conectar: nada foi vinculado.",
    },
    owned: {
      title: "Já conectada em outro lugar",
      detail:
        "Esta conta do WhatsApp Business pertence a outro espaço de trabalho do Eccos. Ela precisa ser desconectada lá antes de ser vinculada aqui.",
    },
    subscription_required: {
      title: "Sem novos números",
      detail:
        "Este espaço de trabalho não pode adicionar novos números, então nada foi vinculado.",
    },
    failed: {
      title: "A Meta recusou a conexão",
      detail: "A Meta recusou a conexão sem dizer por quê.",
    },
  },

  meta: {
    codes: {
      "131047": WINDOW_CLOSED,
      "131026": {
        title: "O destinatário não pode receber mensagens",
        detail:
          "O número não tem WhatsApp, usa uma versão antiga ou não aceitou os termos atuais. O cliente pode atualizar o app e escrever primeiro para este número.",
      },
      "131049": {
        title: "Mensagem não entregue pela Meta",
        detail:
          "A Meta limita as mensagens de marketing que cada cliente recebe e não entregou esta. Recomendamos não reenviá-la imediatamente e tentar novamente mais tarde.",
      },
      "131050": {
        title: "O cliente não recebe mensagens de marketing",
        detail:
          "O cliente desativou as mensagens de marketing da sua empresa, então não é possível enviar a ele esse tipo de modelo.",
      },
      "131051": {
        title: "Tipo de mensagem não suportado",
        detail:
          "O WhatsApp não suporta este tipo de mensagem. Envie-a em um formato compatível.",
      },
      "131053": {
        title: "Não foi possível carregar o arquivo",
        detail:
          "A Meta não conseguiu processar o anexo. Verifique se o formato e o tamanho são compatíveis com o WhatsApp e envie de novo.",
      },
      "131056": {
        title: "Mensagens demais para este cliente",
        detail:
          "Foram enviadas mensagens demais para este cliente em pouco tempo. Aguarde alguns minutos antes de escrever de novo; os outros clientes não são afetados.",
      },
      "130429": {
        title: "Limite de velocidade atingido",
        detail:
          "O número ultrapassou o limite de mensagens por segundo da Meta. Aguarde alguns segundos e envie a mensagem de novo.",
      },
      "10": CREDIT_LINE,
      "2593184": CREDIT_LINE,
      "131005": {
        title: "Envios indisponíveis para este número",
        detail:
          "A Meta negou a permissão de envio para este número. O recebimento de mensagens não é afetado. Para restabelecer os envios, entre em contato com o suporte do Eccos.",
        action: { label: "Falar com o suporte", to: "support" },
      },
      "131042": {
        title: "Problema com a forma de pagamento",
        detail:
          "A Meta não conseguiu cobrar na forma de pagamento desta conta do WhatsApp Business.",
        action: { label: "Abrir pagamentos da Meta", to: "meta-billing" },
      },
      "131031": {
        title: "Conta bloqueada pela Meta",
        detail:
          "A Meta bloqueou esta conta do WhatsApp Business por uma possível violação das suas políticas. Você pode consultar o motivo e solicitar uma análise.",
        action: { label: "Abrir Gerenciador do WhatsApp", to: "meta-account" },
      },
      "368": {
        title: "Conta restrita pela Meta",
        detail:
          "A Meta restringiu esta conta por uma violação das suas políticas. Você pode consultar o motivo e a duração.",
        action: { label: "Abrir Gerenciador do WhatsApp", to: "meta-account" },
      },
      "132000": {
        title: "Parâmetros do modelo incorretos",
        detail:
          "Faltam valores ou eles não correspondem às variáveis do modelo aprovado. Revise o modelo e envie todos os valores necessários.",
        action: { label: "Ir para Modelos", to: "templates" },
      },
      "132001": TEMPLATE_NOT_FOUND,
      "132015": {
        title: "Modelo pausado",
        detail:
          "A Meta pausou este modelo por baixa qualidade. Você pode editá-lo e enviá-lo de novo quando a Meta o aprovar.",
        action: { label: "Ir para Modelos", to: "templates" },
      },
      "132016": {
        title: "Modelo desativado",
        detail:
          "A Meta desativou este modelo de forma permanente após várias pausas. É necessário criar um novo modelo com outro conteúdo.",
        action: { label: "Ir para Modelos", to: "templates" },
      },
    },
    unknown: {
      title: "Não foi possível enviar a mensagem",
      noDescription: "O console ainda não tem uma descrição para este código.",
      noReason: "A Meta não informou o motivo.",
      action: { label: "Falar com o suporte", to: "support" },
    },
    supportSubject: (code: string | null, phoneNumberId: string | null) =>
      `Erro de envio${code ? ` ${code}` : ""}${phoneNumberId ? `, número ${phoneNumberId}` : ""}`,
  },

  actions: {
    signIn: "Entrar",
    createWorkspace: "Criar um espaço de trabalho",
    yourWorkspaces: "Seus espaços de trabalho",
    openWorkspace: (name: string) => `Abrir ${name}`,
  },

  gatewayCard: {
    title: "Não foi possível acessar o gateway",
    before: "O painel não conseguiu acessar o gateway pelo service binding",
    after: ".",
    hint: "Se persistir, confira se o Worker do gateway está publicado e se o service binding aponta para ele, e recarregue a página.",
  },

  workspaceSwitch: (detail: string) =>
    `Não foi possível trocar de espaço de trabalho (${detail}). Tente de novo.`,

  recheck: (detail: string) =>
    `A verificação não foi concluída (${detail}). Tente de novo em instantes.`,
  recheckSubscription:
    "Para recuperar este número é preciso uma assinatura ativa, porque outro número já usa o gratuito.",
};
