import type { SignupErrorCode, SignupErrorCopy } from "../connect-result";
import type { ConnectCopy } from "./en";

type Pair = [done: string, todo: string];

const BUSINESS_SETTINGS = "https://business.facebook.com/settings";
const META_AI_FAQ = "https://faq.whatsapp.com/1326310392254030";

const PAGE_LINKED: SignupErrorCopy = {
  title: "Uma Página do Facebook está vinculada a este número",
  body: "No Meta Business Suite, remova a Página em Configurações, Contas, Páginas, ou use outro número.",
};

const signupErrors: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": {
    title: "Outro portfólio empresarial tem este número",
    body: "Normalmente é o seu provedor de WhatsApp anterior. Peça que ele libere o número e comece de novo.",
  },
  "3441069": {
    title: "Este número está no app comum do WhatsApp",
    body: "Passe-o para o app WhatsApp Business e escolha a opção do app Business, ou use outro número.",
  },
  "3441070": {
    title: "Este número já está em uso no WhatsApp",
    body: "Se ele estiver no app Business, comece de novo com a opção do app Business. Se não, use outro número ou apague antes a conta do WhatsApp dele.",
  },
  "3441072": {
    title: "Este número está no app WhatsApp Business",
    body: "Comece de novo e escolha a opção do app Business, ou use um número que não esteja no app.",
  },
  "3441090": {
    title: "Outra conta do seu portfólio tem este número",
    body: "Remova-o dessa conta do WhatsApp Business no Gerenciador do WhatsApp e comece de novo.",
  },
  "3441071": {
    title: "Sua conta do Facebook precisa da autenticação de dois fatores",
    body: "O portfólio dono deste número exige isso. Ative-a nas configurações de segurança do Facebook e comece de novo.",
  },
  "3441075": {
    title: "A verificação em duas etapas está ativada neste número",
    body: "É o PIN do WhatsApp do número, não o seu login do Facebook. Desative-a e comece de novo.",
  },
  "2655145": {
    title: "A Meta restringiu sua conta do Facebook",
    body: "Veja a restrição na Central de Suporte para Empresas da Meta (Business Support Home), ou peça para outra pessoa da sua empresa conectar o número.",
  },
  "2655123": PAGE_LINKED,
  "2655082": PAGE_LINKED,
  "3441093": {
    title: "Este número ainda está sendo desconectado",
    body: "Isso pode levar de alguns minutos a mais de um dia. Tente de novo mais tarde, ou use outro número.",
  },
  "2494064": {
    title: "Este número está registrado em outro lugar no WhatsApp",
    body: "Ele pode estar no app do WhatsApp ou com outro provedor da API. Remova-o de lá primeiro, ou use outro número.",
  },
};

/** The connect flow, in Brazilian Portuguese. */
export const pt: ConnectCopy = {
  lang: "pt",
  languageLabel: "Idioma",
  steps: [
    "Prepare-se",
    "Seu número",
    "O que a Meta mostra",
    "Conectar",
    "Configurar",
    "Testar",
  ],
  progress: (step: number, total: number) => `Etapa ${step} de ${total}`,
  back: "Voltar",
  stepStates: { done: "Feito: ", now: "Agora: ", next: "Depois: " },
  copyLabels: {
    copy: "Copiar",
    copied: "Copiado",
    failed: "Não foi possível copiar",
  },

  founder: {
    stuck: "Travou em algum momento?",
    write: "Escreva para o Santi",
    who: ", que criou o Eccos. Ele mesmo responde.",
    stillStuck: "Ainda travado? Escreva para mim.",
    sortIt:
      "Sou o Santi e criei o Eccos. Conte o que aconteceu e a gente resolve juntos.",
  },

  ready: {
    title: "Vamos conectar seu número de WhatsApp",
    lead: "Leva uns cinco minutos. Você não precisa de cartão.",
    computerTitle: "Isso funciona melhor em um computador",
    computerBody:
      "Se o número estiver neste celular, a Meta mostra um código quadrado para escanear com ele. Um celular não consegue escanear a própria tela.",
    copyLink: "Copie o link para abrir lá",
    needsLabel: "Tenha estas três coisas em mãos",
    needs: [
      {
        title: "Uma conta do Facebook",
        body: "A sua pessoal serve. A Meta é dona do WhatsApp e usa essa conta para saber quem você é. Nada é publicado.",
      },
      {
        title: "O celular com o número, perto de você",
        body: "A Meta vai pedir que você escaneie um código com ele, ou vai enviar um código por SMS ou ligação.",
      },
      {
        title: "Um número que nenhum outro serviço de WhatsApp esteja usando",
        body: "Um chatbot, um CRM ou uma agência já conectou este número? Peça que liberem primeiro. Se você só usa no celular, está tudo certo.",
      },
    ],
    ownership: "Seu número e sua conta da Meta continuam sendo seus.",
    continue: "Já tenho, continuar",
    continueHere: "\u00a0aqui",
  },

  path: {
    title: "Onde você usa este número hoje?",
    lead: "Escolha a opção certa. Não dá para mudar depois que a janela da Meta abrir.",
    businessApp: {
      title: "No app WhatsApp Business do meu celular",
      detail:
        "Você continua usando o app exatamente como hoje. O Eccos funciona junto com ele.",
    },
    newNumber: {
      title: "É um número novo, ou não está no WhatsApp",
      detail: "A Meta confirma com um código por SMS ou ligação.",
      warn: "Um número que está no WhatsApp hoje para de funcionar no app.",
    },
    notSure: "Não sabe qual app você tem?",
    check: "Me ajude a conferir",
  },

  icon: {
    title: "Qual ícone do WhatsApp está no seu celular?",
    lead: "Olhe o app que você abre para responder seus clientes.",
    regular: {
      title: "Um telefone dentro de um balão",
      name: "O app se chama WhatsApp.",
    },
    business: {
      title: "Uma letra B dentro de um balão",
      name: "O app se chama WhatsApp Business.",
    },
    moveTitle: "Então passe primeiro o número para o WhatsApp Business",
    moveBody:
      "A Meta só vincula o app Business. A mudança leva uns dez minutos e suas conversas vêm junto.",
    moveSteps: [
      { text: "Instale o WhatsApp Business pela loja de apps do seu celular." },
      {
        text: "Abra e entre com o mesmo número.",
        note: "Ele oferece trazer suas conversas.",
      },
      {
        text: "Use normalmente.",
        note: "A Meta costuma pedir cerca de uma semana de uso normal antes de deixar você conectar.",
      },
    ],
    movedContinue: "Já passei, continuar",
    continue: "Continuar",
  },

  brief: {
    title: "Isto é o que a Meta vai pedir",
    lead: "A Meta abre na própria janelinha. Ela mostra quatro telas, nesta ordem. Leia uma vez para nada pegar você de surpresa.",
    newNumberWarnLead: "Este número está no WhatsApp hoje?",
    newNumberWarn:
      "Ele vai parar de funcionar no app quando você terminar. Se quiser manter o app, volte e escolha a outra opção.",
    ready: "Pronto. A Meta abre na própria janela.",
    keepOpen: "Deixe esta página aberta.",
    open: "Abrir a Meta",
  },

  screens: {
    login: {
      title: "Entre com o Facebook",
      body: "Use a sua própria conta. Se perguntar “Continuar como…?”, diga que sim.",
    },
    business: {
      title: "Escolha sua empresa",
      body: "A Meta chama isso de “portfólio empresarial”. Escolha o seu na lista. Se a lista estiver vazia, crie um com o nome da sua empresa.",
    },
    qr: {
      title: "Escaneie um código quadrado com o celular",
      body: "A Meta envia uma mensagem para o seu app WhatsApp Business. Abra, toque no botão e aponte o celular para o código na tela do computador.",
      accessCode:
        "Se o código não escanear, escolha “Usar um código de acesso” na mesma tela.",
    },
    history: {
      title: "Decida sobre suas conversas antigas",
      body: "Diga sim para ver também suas conversas recentes no Eccos. Diga não para começar a partir de hoje. As duas opções funcionam, e o celular guarda tudo de qualquer jeito.",
    },
    details: {
      title: "Digite seu número e o nome da sua empresa",
      body: "Escreva o número com o código do país. O nome é o que seus clientes vão ver, então use o nome real da sua empresa.",
    },
    code: {
      title: "Digite o código que a Meta enviar",
      body: "Escolha SMS ou ligação. Um código de seis dígitos chega ao celular em poucos segundos. Digite na janela da Meta.",
    },
  },

  preflight: {
    question:
      "Você já usou este número com outra ferramenta de WhatsApp ou recurso da Meta?",
    no: "Não",
    yes: "Sim, ou não tenho certeza",
    lead: "A Meta recusa um número que ainda esteja ligado a qualquer um destes, e mostra só um por vez. Resolva agora os que se aplicam, de uma vez:",
    items: [
      {
        title: "O agente de IA da Meta no app WhatsApp Business",
        shows: "A Meta diz que está conectado ao Meta Business Agent (#3441060)",
        how: "No app: Ferramentas, depois Meta Business Agent, depois Configurações de resposta, depois Desconectar IA.",
      },
      {
        title: "Uma Página do Facebook vinculada ao número",
        shows: "A Meta diz que já está conectado a uma Página do Facebook (#2655123)",
        how: "No app: Configurações, depois Ferramentas comerciais, depois Facebook e Instagram, depois Remover a conta do WhatsApp. O botão do WhatsApp da Página para de funcionar. Suas conversas continuam.",
      },
      {
        title:
          "Uma cópia não verificada em outra conta do WhatsApp, como um app de teste de um desenvolvedor",
        shows: "A Meta mostra o número em cinza: “Não qualificado” (#2655122)",
        how: "Nas Configurações do negócio: Contas, depois Contas do WhatsApp, depois essa conta, depois Contas do WhatsApp vinculadas, depois Desvincular. Depois, na janela da Meta, escolha “Adicionar um novo número” e digite.",
      },
      {
        title:
          "Outro provedor de WhatsApp, como um chatbot, um CRM ou uma agência",
        shows: "A Meta diz que está em uma conta do WhatsApp Business de um portfólio que você não gerencia (#3441067)",
        how: "Peça que eles liberem o número da conta do WhatsApp deles e espere a confirmação.",
      },
    ],
  },

  live: {
    kicker: "Ao vivo",
    opening: "Abrindo a janela da Meta",
    open: "A janela da Meta está aberta",
    lead: "Termine por lá. Esta lista se atualiza sozinha, você não precisa clicar em nada aqui.",
    slowTitle: "Não está vendo a janela da Meta?",
    slowBody:
      "Ela pode estar escondida atrás desta. Procure uma segunda janela do navegador. Se nada abriu, o navegador bloqueou, e isso se resolve rápido.",
    showFix: "Me mostre como resolver",
    fixLast: "Clique em Abrir a Meta de novo, aqui embaixo.",
    cancel: "Cancelar e voltar",
    reopen: "Abrir a Meta de novo",
    stuck: "Travou dentro da Meta?",
    stuckItems: {
      qr: {
        title: "O código QR não escaneia",
        body: "Escolha “Usar um código de acesso” na mesma tela.",
      },
      greyed: {
        title: "Meu número está cinza ou não aparece na lista",
        body: "Escolha “Adicionar um novo número” e digite à mão.",
      },
      error: {
        title: "A Meta mostra um erro",
        body: "Anote o código (#…) e feche a janela da Meta. Esta página mostra como resolver.",
      },
    },
    rows: {
      opened: ["A janela da Meta abriu", "A janela da Meta abre"] as Pair,
      finished: [
        "Você terminou as quatro telas da Meta",
        "Você termina as quatro telas da Meta",
      ] as Pair,
      connected: [
        "A Meta passou seu número para o Eccos",
        "A Meta passa seu número para o Eccos",
      ] as Pair,
      first: [
        "Sua primeira mensagem chegou",
        "Sua primeira mensagem chega",
      ] as Pair,
    },
    screens: {
      "business-app":
        "Entrar, escolher sua empresa, escanear o código, conversas antigas.",
      "new-number":
        "Entrar, escolher sua empresa, seu número e nome, o código.",
    },
    waits:
      "Não conseguimos ver dentro da janela da Meta, então esta etapa espera por você.",
    automatic: "Automático. Leva alguns segundos.",
    firstAfter:
      "Só mais um minuto. Escolha o que quer fazer e a gente testa junto.",
    firstBefore: "A última etapa. A gente faz junto.",
  },

  connected: {
    kicker: "Conectado",
    title: "Seu número está conectado",
    yourNumber: "Seu número",
    isNow: " agora está no Eccos.",
    nothingChanged: " Nada mudou no seu celular.",
    stays: "Seu número continua conectado se você sair desta página.",
    continue: "Continuar",
  },

  popupFix: {
    clickIcon: "Clique neste ícone",
    whatToDo: "O que fazer",
    icon: "Clique no pequeno ícone de uma janela com um X.",
    iconNote:
      "Fica no alto desta janela, na ponta direita da barra com o endereço do site.",
    allow: (host: string) =>
      `Escolha “Sempre permitir pop-ups e redirecionamentos de ${host}” e depois Concluído.`,
    last: "Clique no botão verde abaixo.",
    noIcon:
      "Abra o ícone de cadeado à esquerda da barra de endereço, depois Configurações do site, e coloque Pop-ups e redirecionamentos em Permitir. Depois clique no botão verde.",
    thisSite: "este site",
  },

  trouble: {
    notConnected: "Não conectado",
    notYet: "Ainda não conectado",
    notOpened: "A Meta não abriu",
    notFinished: "Não terminado",
    notHere: "Não conectado aqui",
    whatToDo: "O que fazer",
    otherNumber: "Usar outro número",
    fixedRetry: "Já resolvi, abrir a Meta de novo",
    tryAgain: "Tentar de novo",
    startAgain: "Começar de novo",
    openAgain: "Abrir a Meta de novo",
    noIconLink: "Não vejo esse ícone",
    somethingElse: "Aconteceu outra coisa?",
    oneAtATime: (others: string) =>
      `A Meta mostra um bloqueio por vez. Resolva estes agora também, se se aplicarem: ${others}.`,
    blockerNames: {
      "meta-ai": "o agente de IA da Meta",
      page: "uma Página do Facebook vinculada",
      unverified: "uma cópia não verificada em outra conta do WhatsApp",
      provider: "outro provedor de WhatsApp",
    },

    provider: {
      title: "Outro provedor ainda está com este número",
      body: "A Meta diz que o número já está conectado por outro serviço de WhatsApp. Normalmente é um chatbot, um CRM ou uma agência que você usou antes. Só eles podem liberar.",
      steps: [
        {
          text: "Escreva para esse provedor e peça que libere seu número da conta do WhatsApp dele.",
        },
        { text: "Espere a confirmação.", note: "Pode levar um ou dois dias." },
        {
          text: "Volte aqui e abra a Meta de novo.",
          note: "Nada se perde aqui.",
        },
      ],
      copyRelease: "Copiar uma mensagem para enviar a eles",
      release:
        "Olá. Estamos levando nosso número de WhatsApp para outro provedor. Vocês poderiam liberá-lo da sua conta do WhatsApp Business, para que possamos conectá-lo lá? A Meta informa que ele ainda está no portfólio empresarial de vocês (erro 3441067). Muito obrigado.",
    },
    regularApp: {
      title: "Este número está no WhatsApp comum, não no WhatsApp Business",
      body: "A Meta só consegue vincular o app Business. Não há nada de errado com seu número. Ele só precisa ser transferido antes, e suas conversas vêm junto.",
      steps: [
        {
          text: "No celular, instale o app chamado WhatsApp Business.",
          note: "O ícone dele tem uma letra B.",
        },
        {
          text: "Abra e entre com este mesmo número.",
          note: "Diga sim quando ele oferecer trazer suas conversas.",
        },
        {
          text: "Use normalmente por cerca de uma semana.",
          note: "A Meta pede algum uso normal antes de deixar um número conectar.",
        },
        { text: "Volte aqui." },
      ],
      retry: "Já passei, tentar de novo",
    },
    pin: {
      title: "A Meta pediu um PIN de seis dígitos",
      body: "É o PIN da “verificação em duas etapas” do seu número de WhatsApp. Alguém configurou isso no passado: talvez você, talvez um serviço que você usou antes. Não é o código que a Meta envia por SMS.",
      casesLabel: "Qual é o seu caso?",
      cases: [
        {
          title: "Sei o PIN",
          body: "Comece de novo e digite quando a Meta pedir.",
        },
        {
          title: "Esqueci, e o número está no meu celular",
          body: "Abra o WhatsApp Business no celular. Vá em Configurações, depois Conta, depois Verificação em duas etapas. Toque em Desativar, ou Alterar PIN. Depois comece de novo.",
        },
        {
          title: "Outro serviço configurou",
          body: "Peça que eles desativem a verificação em duas etapas do seu número, ou que passem o PIN para você. Se não responderem, escreva para mim aqui embaixo.",
        },
      ],
    },
    popup: {
      title: "Seu navegador bloqueou a janela da Meta",
      body: "Os navegadores bloqueiam janelas novas para proteger você. Basta permitir uma vez para este site. Nada está quebrado.",
    },
    "meta-ai": {
      title: "O agente de IA da Meta está ativado no seu app WhatsApp Business",
      body: "A Meta não deixa o agente de IA dela e uma conexão como o Eccos dividirem um número, então você precisa escolher um. Desativar o agente mantém suas conversas e o app.",
      steps: [
        {
          text: "No app WhatsApp Business, abra Ferramentas, depois Meta Business Agent.",
          note: "Fica em Ferramentas, não em Configurações.",
        },
        { text: "Abra Configurações de resposta." },
        {
          text: "Toque em Desconectar IA.",
          note: "No iPhone se chama Apagar seu agente de IA.",
        },
        {
          text: "Confirme com Desconectar e apagar a IA.",
          link: { href: META_AI_FAQ, label: "Guia da Meta" },
        },
      ],
    },
    unverified: {
      title: "Seu número está, sem verificação, em outra conta do WhatsApp",
      body: "A Meta deixa o número cinza (“Não qualificado”) porque uma cópia inacabada dele está em outra conta do WhatsApp da sua empresa, normalmente um app de teste de um desenvolvedor. Remover essa cópia não faz perder nada.",
      steps: [
        {
          text: "Abra as Configurações do negócio da Meta.",
          link: {
            href: BUSINESS_SETTINGS,
            label: "business.facebook.com/settings",
          },
        },
        {
          text: "Vá em Contas, depois Contas do WhatsApp, e abra a conta que tem a cópia não verificada.",
          note: "Não a que tem o nome da sua empresa e que você usa todo dia.",
        },
        { text: "Abra a aba Contas do WhatsApp vinculadas." },
        {
          text: "Na linha do seu número, marcada como não verificada, abra o menu ⋯ e escolha Desvincular.",
        },
        {
          text: "Abra a Meta de novo. Quando ela listar os números, escolha “Adicionar um novo número” e digite o seu à mão.",
        },
      ],
    },
    page: {
      title: "Seu número está vinculado a uma Página do Facebook",
      body: "A Meta não conecta um número que seja o WhatsApp de uma Página do Facebook. Desvincular faz parar o botão do WhatsApp da Página e os anúncios que abrem o WhatsApp. Suas conversas e contatos continuam.",
      steps: [
        {
          text: "Se o erro da Meta mostrar um link para desvincular sua conta, use-o.",
        },
        {
          text: "Se não, no app WhatsApp Business: Configurações, depois Ferramentas comerciais, depois Facebook e Instagram, depois Remover a conta do WhatsApp.",
        },
        { text: "Abra a Meta de novo." },
      ],
      alternative:
        "Quer um botão do WhatsApp na Página mesmo assim? Vincule outro número à Página, ou coloque nela um link wa.me com o seu número.",
    },
    pairing: {
      title:
        "A Meta não conseguiu chegar ao app WhatsApp Business do seu celular",
      body: "Na etapa do código QR, a Meta pareia seu celular com a conexão. Isso falha quando o app está fechado, em repouso ou desatualizado.",
      steps: [
        {
          text: "Atualize o WhatsApp Business pela loja de apps do seu celular.",
        },
        {
          text: "Abra o app e deixe aberto, com a tela ligada, até a janela da Meta terminar.",
        },
        {
          text: "Abra a Meta de novo. Se o código QR não escanear, escolha “Usar um código de acesso” na mesma tela.",
          note: "Depois siga as etapas da Meta para digitar o código no app WhatsApp Business.",
        },
      ],
    },
    retry: {
      title: "Sem problema, nada mudou",
      body: "A Meta lembra quase tudo o que você digitou. Abra de novo e continue de onde parou.",
      steps: [
        { text: "O Facebook não deixou você entrar? Em uma nova aba, entre primeiro em facebook.com.", note: "Se o Facebook pedir para confirmar que é você, conclua isso lá." },
        { text: "Volte para esta aba e abra a Meta de novo." },
      ],
    },
    refused: {
      title: "A Meta não usa um número que ainda esteja ligado a outra coisa",
      body: "Encontre abaixo a mensagem que a Meta mostrou e remova essa ligação. A Meta mostra só uma de cada vez, então remova também qualquer outra que se aplique.",
    },
    closedQr: {
      title: "A janela da Meta fechou na etapa do código QR",
      body: "Nada mudou. Se o código não escaneou, a mesma tela tem outra forma de entrar.",
      steps: [
        { text: "Abra a Meta de novo e avance até a tela do código QR." },
        {
          text: "Escolha “Usar um código de acesso”.",
          note: "Depois siga as etapas da Meta para digitar o código no app WhatsApp Business.",
        },
        {
          text: "O número está no celular em que você está lendo isto?",
          note: "Faça pelo computador. Um celular não consegue escanear a própria tela.",
        },
      ],
      activity:
        "A Meta disse que falta atividade no número? Use no app WhatsApp Business por cerca de uma semana e tente de novo.",
    },
    picker: {
      title: "Qual mensagem a Meta mostrou?",
      body: "A janela da Meta fechou antes do fim. Nada mudou, seu número funciona como antes. Escolha o que você viu e mostramos como resolver.",
      label: "O que você viu?",
      options: {
        retry: "Fechei, ou não consegui entrar no Facebook",
        refused: "A Meta disse que meu número não pode ser usado",
        pairing: "O código QR ou o pareamento com meu celular falhou",
        other: "Outra coisa",
      },
    },
    failTitle: "A conexão não terminou",
    workspaceTitle: "Este número já está no seu outro espaço de trabalho",
  },

  signupErrors,
  unknownSignupError: "A Meta não conectou o número",
  unknownSignupBody:
    "A janela da Meta foi fechada antes de um número ser conectado. Nada mudou. Comece de novo quando estiver pronto.",

  write: {
    title: "Escreva para mim e a gente resolve junto",
    lead: "Sou o Santi. Criei o Eccos e leio cada mensagem pessoalmente. Você não precisa das palavras certas. Conte o que você viu.",
    label: "O que aconteceu?",
    technicalLead: "A gente adiciona a parte técnica para você.",
    technicalRest: "O Santi vai ver isto junto da sua mensagem:",
    opens: "Seu app de e-mail abre com tudo pronto.",
    send: "Enviar para o Santi",
  },
};
