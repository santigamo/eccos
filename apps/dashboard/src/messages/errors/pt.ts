import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

const CREDIT_LINE = {
  title: "A Meta recusou os envios deste número",
  detail:
    "Em geral a linha de crédito de um provedor anterior ainda está vinculada na Meta. Veja Como resolver em Números.",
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
      "totp-required": {
        title: "Configure a verificação em duas etapas",
        detail:
          "Esta ação é protegida. Configure a verificação em duas etapas em Configurações e tente de novo.",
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
      title: "Os envios estão pausados",
      detail:
        "Este espaço de trabalho não tem uma assinatura ativa, então nada foi enviado. Reative-a em Configurações, em Cobrança.",
    },
    rate_limited: {
      title: "Limite de envios atingido",
      detail:
        "Este espaço de trabalho atingiu o limite de envios. Ele é compartilhado com a API, então espere um pouco e tente de novo.",
    },
    no_phone: {
      title: "Número não está mais disponível",
      detail:
        "Esse número não está mais registrado nesta conta do WhatsApp Business. Recarregue a página e escolha outro.",
    },
    recipient_not_allowlisted: {
      title: "Destinatário não permitido",
      detail:
        "Este destinatário não está na lista permitida do número de teste. Adicione-o em WhatsApp > Configuração da API, no App Dashboard da Meta, e tente de novo.",
    },
    template_not_found: {
      title: "Modelo não disponível",
      detail:
        "A Meta não tem uma tradução aprovada deste modelo no idioma escolhido. Veja o status dele no Gerenciador do WhatsApp.",
    },
    in_progress: {
      title: "Envio não confirmado",
      detail:
        "Uma tentativa anterior deste envio não foi confirmada e talvez já tenha sido enviada. Confira a conversa antes de enviar de novo.",
    },
    unknown: {
      title: "Envio não confirmado",
      detail:
        "A Meta não confirmou este envio, então ele talvez já tenha sido enviado. Confira a conversa antes de enviar de novo.",
    },
    key_reused: {
      title: "Envio não repetido",
      detail:
        "Este envio já foi usado para outra mensagem. Recarregue a página e tente de novo.",
    },
    parameter_mismatch: {
      title: "Os parâmetros não batem",
      detail:
        "A Meta esperava outros parâmetros para este modelo. O conteúdo aprovado pode ter mudado desde que a página carregou.",
    },
    window_closed: {
      title: "Fora da janela de 24 horas",
      detail:
        "O WhatsApp só permite texto livre até 24 horas depois da última mensagem do cliente. Envie um modelo aprovado.",
    },
    graph: {
      title: "A Meta recusou o envio",
      detail: "A Meta recusou a mensagem sem dizer por quê.",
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
      "131047": {
        title: "Fora da janela de 24 horas",
        detail:
          "O cliente não escreveu nas últimas 24 horas, então o WhatsApp só aceita um modelo aprovado. Envie um modelo para retomar a conversa.",
      },
      "131026": {
        title: "O destinatário não pode receber mensagens",
        detail:
          "O número não está no WhatsApp, usa um app desatualizado ou não aceitou os termos mais recentes do WhatsApp. Peça ao cliente que atualize o WhatsApp e escreva primeiro para este número.",
      },
      "131049": {
        title: "Retida pela Meta",
        detail:
          "A Meta não entregou esta mensagem para preservar o engajamento do cliente, geralmente porque ele recebeu muitas mensagens de marketing. Não é um erro do Eccos: tente mais tarde em vez de reenviar agora.",
      },
      "131050": {
        title: "O cliente parou de receber mensagens de marketing",
        detail:
          "O cliente escolheu não receber mais mensagens de marketing desta empresa. Não tente de novo.",
      },
      "131051": {
        title: "Tipo de mensagem não suportado",
        detail:
          "O WhatsApp não suporta este tipo de mensagem. Envie-a como um tipo suportado.",
      },
      "131053": {
        title: "Falha no upload da mídia",
        detail:
          "A Meta não conseguiu fazer o upload da mídia desta mensagem. Confira se o tipo e o tamanho do arquivo são suportados e envie de novo.",
      },
      "131056": {
        title: "Mensagens demais para este cliente",
        detail:
          "Este número enviou mensagens demais para o mesmo cliente em pouco tempo. Aguarde antes de escrever para ele de novo; os outros clientes não são afetados.",
      },
      "130429": {
        title: "Limite de velocidade atingido",
        detail:
          "Este número atingiu o limite de mensagens por segundo da Meta. Aguarde um instante e envie de novo, ou envie mais devagar.",
      },
      "10": CREDIT_LINE,
      "2593184": CREDIT_LINE,
      "131005": {
        title: "A Meta negou o acesso",
        detail:
          "A Meta não deixa o Eccos enviar deste número: é um problema de permissões do lado da Meta, muitas vezes com o novo modelo de contas dos números que também usam o app WhatsApp Business. O app continua funcionando no seu celular e as mensagens recebidas continuam chegando. Fale com o suporte do Eccos e não conecte o número de novo: isso não resolve.",
      },
      "131042": {
        title: "Problema de pagamento",
        detail:
          "A Meta encontrou um problema na forma de pagamento desta conta do WhatsApp Business. Confira a cobrança no Gerenciador do WhatsApp.",
      },
      "131031": {
        title: "Conta bloqueada",
        detail:
          "A Meta bloqueou esta conta do WhatsApp Business, geralmente por violação de política. Confira o status dela no Gerenciador do WhatsApp.",
      },
      "368": {
        title: "Bloqueada por violação de política",
        detail:
          "A Meta restringiu esta conta do WhatsApp Business por violar uma política da plataforma. Revise a violação no Gerenciador do WhatsApp.",
      },
      "132000": {
        title: "Os parâmetros não correspondem",
        detail:
          "O envio não preencheu as variáveis do modelo como aprovado. Confira o modelo e envie todos os valores que ele espera.",
      },
      "132001": {
        title: "Modelo indisponível",
        detail:
          "O modelo não existe neste idioma ou ainda não foi aprovado. Confira nome, idioma e status em Modelos.",
      },
      "132015": {
        title: "Modelo pausado",
        detail:
          "A Meta pausou este modelo por baixa qualidade. Edite-o e envie de novo quando a Meta o aprovar.",
      },
      "132016": {
        title: "Modelo desativado",
        detail:
          "A Meta desativou este modelo de vez após várias pausas por baixa qualidade. Crie um novo modelo com conteúdo diferente.",
      },
    },
    unknown: {
      title: "Erro da Meta",
      noDescription: "O console ainda não tem descrição para este código.",
      noReason: "A Meta não disse por quê.",
    },
  },

  /** What a failure screen offers to do next. */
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
};
