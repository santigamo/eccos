import { DATA_TERMS, MARKET, PRICING, SITE, first, extra, mid, high, beyond, monthlyPrice } from "../facts";
import type { Copy, FaqGroup, FullLocaleContent } from "../types";

const eur = (n: number) => `€ ${n}`;
const verified = new Date(MARKET.verified).toLocaleDateString("pt-BR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const metaDoc =
  "https://developers.facebook.com/docs/whatsapp/embedded-signup/custom-flows/onboarding-business-app-users";
const usd = (n: number) => `US$ ${String(n).replace(".", ",")}`;
const price = PRICING.firstNumber;
const setupHours = PRICING.setupWindowHours;
const pauseDays = PRICING.unstartedPauseDays;
const usdPerMessage = String(MARKET.twilio.perMessageUsd).replace(".", ",");
const usdTwilioTotal = (MARKET.twilio.perMessageUsd * 20000).toLocaleString("pt-BR");

const copy: Copy = {
  definition: `O Eccos é um gateway de WhatsApp de código aberto (MIT) sobre a API oficial do WhatsApp Business (a Cloud API da Meta): conecta um ou cinquenta números, seus ou de seus clientes, repassa todos os eventos entre a Meta e os seus sistemas e é cobrado por número conectado, a partir de ${eur(first.monthly)} por mês, sem tarifa nem margem por mensagem.`,
  features: [
    "Sobre a Cloud API oficial da Meta do WhatsApp: sem automação do WhatsApp Web e sem risco de banimento",
    "Coexistência: a empresa continua respondendo pelo celular enquanto a API envia e recebe no mesmo número",
    "Mensagens recebidas e estados de entrega normalizados e reenviados ao seu backend, assinados com HMAC e retentados com backoff exponencial",
    "Envio de mensagens, templates e mídia por uma superfície HTTP pequena e estável",
    "Cadastro com Embedded Signup para que cada empresa conecte o próprio número",
    "Console do operador com status, registros de mensagens e eventos e a fila de reenvio",
    "Endpoint de apagamento por número, para o GDPR",
    "Servidor MCP em https://mcp.eccos.chat/mcp: Claude, ChatGPT, Muse, Claude Code ou Codex configuram e verificam seu WhatsApp por você, com a sua conta e sem passar do seu papel",
    "Roda inteiro na Cloudflare Workers + Durable Objects, ou como um gateway menor de um só número em um único binário do Bun ou no Docker, sem banco de dados nem fila externos",
    "Licença MIT e hospedável por você: seu app da Meta, seu token, sua infraestrutura",
  ],
  isNot: [
    "O Eccos não revende mensagens: nunca as mede nem aplica margem, e a Meta cobra diretamente de cada empresa as mensagens que ela cobra.",
    "O Eccos não usa o WhatsApp Web nem nenhum cliente obtido por engenharia reversa, ao contrário de Evolution API, WAHA ou OpenWA. Ele chama a Cloud API oficial da Meta.",
    "O Eccos não é um construtor de chatbots nem tem editor visual de fluxos: é um gateway, e a lógica da conversa fica com a sua aplicação.",
    "O Eccos não é um CRM nem um helpdesk. O console tem uma caixa de entrada em que o espaço de trabalho lê as conversas e responde ou reage a elas, mas não há tickets, atribuições nem fichas de cliente: essa lógica é da sua aplicação.",
    "O Eccos é um projeto independente, sem afiliação, aval ou patrocínio da Meta Platforms.",
  ],
  faq: [
    {
      q: "Meu número de WhatsApp pode ser banido por usar o Eccos?",
      a: "Não. O Eccos funciona sobre a Cloud API oficial da Meta, não sobre automação do WhatsApp Web, então não existe sessão de engenharia reversa para os sistemas antiabuso do WhatsApp detectarem. Essa é a diferença para gateways não oficiais como Evolution API, WAHA ou OpenWA, que operam um cliente de engenharia reversa e têm risco real de restrição.",
    },
    {
      q: "O que é coexistência e o Eccos oferece suporte?",
      a: "A coexistência permite que uma empresa continue respondendo pelo app WhatsApp Business no celular enquanto o mesmo número também envia e recebe pela Cloud API. O Eccos oferece suporte e reenvia ao seu backend as respostas manuais da equipe como eventos echo, então o seu sistema vê a conversa inteira e não só o que ele mesmo enviou.",
    },
    {
      q: "Quanto custa o Eccos e o que pago à Meta?",
      a: `O Eccos Cloud é cobrado por número conectado: ${eur(first.monthly)} por mês pelo primeiro número, +${eur(extra.monthly)} para os números 2 a 5, ${eur(mid.monthly)} fixos de 6 a 15, ${eur(high.monthly)} fixos de 16 a 50 e +${eur(beyond.plusPerNumber)} por número a partir do 51º, sem IVA. As mensagens são ilimitadas em todos os planos e o Eccos nunca as mede; a Meta cobra diretamente de cada empresa as mensagens que cobra, na forma de pagamento da própria empresa. Você cria a conta e conecta o primeiro número sem cartão e só paga quando ele funciona: quando a primeira mensagem dele é entregue ou o seu sistema recebe a primeira mensagem. A partir daí você tem ${setupHours} horas para terminar a configuração e assinar. Se ele nunca funcionar, você nunca paga. Um número que não começou a funcionar ${pauseDays} dias depois de conectado fica em pausa, com um aviso dois dias antes. Um segundo número exige a assinatura, e você pode cancelar quando quiser, com efeito no fim do período. O pagamento e as notas ficam por conta da Creem, a merchant of record. Hospedar você mesmo é grátis, com licença MIT.`,
    },
    {
      q: "O Eccos é um provedor oficial da API do WhatsApp Business?",
      a: "O Eccos Cloud é um Tech Provider verificado pela Meta: a Meta verificou a empresa e aprovou o app do Eccos no App Review, e cada número se conecta pelo Embedded Signup da Meta à API oficial do WhatsApp Business (a Cloud API). O Eccos não é um Solution Partner (BSP) e não revende mensagens: a Meta cobra diretamente de cada empresa.",
    },
    {
      q: "Como o preço do Eccos se compara ao da Twilio, da 360dialog ou ao uso direto da Cloud API?",
      a: `Preços de tabela lidos em ${verified}: a Twilio cobra US$ ${usdPerMessage} por mensagem, recebida ou enviada, além das tarifas da Meta; a 360dialog cobra ${eur(MARKET.dialog360.perNumberEur)} por número ao mês, sem margem por mensagem; o Eccos Cloud cobra ${eur(first.monthly)} por mês pelo primeiro número e ${eur(monthlyPrice(10))} por dez, sem tarifa por mensagem. Usar a Cloud API da Meta diretamente não tem taxa de provedor, mas você mesmo constrói o cadastro, os webhooks, as retentativas e o armazenamento, que é o que o Eccos hospedado por você entrega de graça. A tabela completa está em https://eccos.chat/pt/pricing.`,
    },
    {
      q: "Posso hospedar o Eccos por conta própria ou sair do Eccos Cloud para o meu servidor?",
      a: "Sim, as duas coisas. O Eccos tem licença MIT e não precisa de banco de dados nem fila externos. Completo, ele roda na Cloudflare Workers com Durable Objects; o binário do Bun, também no Docker, é um gateway menor para um só número, que envia, recebe e reenvia, sem console. A saída do Eccos Cloud está documentada passo a passo em https://eccos.chat/migrate, incluindo o que não dá para exportar.",
    },
    {
      q: "Vocês guardam as minhas mensagens?",
      a: `No Eccos Cloud, o histórico de conversas é guardado para sempre por padrão, ou por um prazo que você define entre ${DATA_TERMS.conversationRetentionMinDays} e ${DATA_TERMS.conversationRetentionMaxDays} dias. As mídias ficam guardadas junto com as mensagens. O buffer de reenvio apaga o conteúdo das mensagens após ${DATA_TERMS.contentRetentionDays} dias por padrão; o operador configura entre ${DATA_TERMS.contentRetentionMinDays} e ${DATA_TERMS.contentRetentionMaxDays} dias. O armazenamento fica fixado na jurisdição da União Europeia da Cloudflare. Os dados nunca são cruzados entre empresas, vendidos nem compartilhados com corretores de dados, e nunca são usados para publicidade nem para treinar modelos; há apagamento por número pela API. Hospedado por você, nada disso chega até nós.`,
    },
    {
      q: "Preciso do meu próprio app da Meta ou de ser Tech Provider?",
      a: "Hospedando por conta própria, você traz o seu app da Meta e a sua conta do WhatsApp Business, e o Eccos guarda essas credenciais para que seus apps falem só com a superfície HTTP dele. No Eccos Cloud isso não é preciso: a Meta revisou e aprovou o app do Eccos, então a empresa conecta o próprio número pelo Embedded Signup sem precisar ser Tech Provider.",
    },
  ],
  offerDescription:
    "Eccos Cloud, por número conectado e por mês: € 5 pelo primeiro número, mensagens ilimitadas. Hospedar você mesmo é grátis, com licença MIT.",
  unitText: "número conectado",
};

const [ban, coexistence, cost, official, compare, selfHost, , metaApp] = copy.faq;

const faqPage: FaqGroup[] = [
  {
    id: "pricing",
    title: "Preço e pagamento",
    items: [
      cost,
      {
        q: "O preço mensal inclui tudo, ou há taxa de adesão ou cobrança por mensagem?",
        a: "O preço mensal por número conectado é tudo o que o Eccos cobra. Não há taxa de adesão nem cobrança por mensagem: as mensagens são ilimitadas em todos os planos. Os preços não incluem IVA, que é somado na hora do pagamento. O único outro custo é o que a Meta cobra por algumas mensagens, e isso a Meta fatura diretamente à sua empresa.",
      },
      {
        q: "A Meta cobra à parte pelas mensagens de template?",
        a: "Sim. As mensagens de template, as que a empresa envia para iniciar uma conversa, são cobradas pela Meta com tarifas próprias, por país e categoria (marketing, utilidade, autenticação). As respostas dentro das 24 horas depois que um cliente escreve para você são gratuitas até 1.000 por número ao mês; a partir daí a Meta cobra. A Meta cobra essas tarifas na forma de pagamento da conta do WhatsApp Business da sua própria empresa. O Eccos não participa dessa cobrança e não soma nada por cima.",
      },
      {
        q: "Posso testar o Eccos antes de pagar?",
        a: `Sim. Conecte seu número primeiro e pague só quando ele funcionar. Você cria a conta e conecta o primeiro número sem cartão. Ele funciona quando a primeira mensagem dele é entregue, ou quando o seu sistema recebe a primeira mensagem vinda do Eccos. A partir daí você tem ${setupHours} horas para terminar a configuração e assinar; se não fizer isso, o número fica em pausa até você assinar, e as mensagens que chegarem ficam guardadas enquanto isso. Se ele nunca funcionar, você nunca paga. Um número que não começou a funcionar ${pauseDays} dias depois de conectado fica em pausa, com um aviso dois dias antes. Um segundo número exige a assinatura. Você pode cancelar quando quiser, na seção de cobrança do console.`,
      },
      compare,
    ],
  },
  {
    id: "meta",
    title: "Conta da Meta, verificação e cobrança",
    items: [
      {
        q: "Preciso de algum outro provedor além do Eccos?",
        a: "Não. Você precisa de uma conta empresarial da Meta com uma conta do WhatsApp Business, que dá para criar durante a conexão do número, e de uma forma de pagamento na Meta para as mensagens que a Meta cobra. O Eccos cobre o resto: a conexão com a API oficial, o console, a API e os webhooks.",
      },
      {
        q: "Preciso da verificação da empresa na Meta para começar?",
        a: "Não. Sem verificação, a Meta deixa a empresa iniciar conversas com até 250 clientes diferentes em 24 horas corridas, usando mensagens de template, valor compartilhado por todos os números do portfólio empresarial. Verificar a empresa, ou entregar 2.000 mensagens de template de boa qualidade em 30 dias, eleva o limite para 2.000. Depois disso ele sobe automaticamente conforme você usa. Cada empresa se verifica sozinha, no próprio portfólio empresarial da Meta; o Eccos não precisa fazer nada.",
      },
      official,
      {
        q: "O que acontece se a Meta suspender o app do Eccos?",
        a: "O seu número, a sua conta do WhatsApp Business e a sua cobrança na Meta pertencem à sua empresa, então continuam sendo seus. O app WhatsApp Business no seu celular não depende do Eccos. O envio e o recebimento pela API parariam. Para migrar para outro provedor, ou para o Eccos no seu próprio servidor, você desconecta o Eccos no app e conecta o número de novo pelo novo provedor.",
      },
      {
        q: "Cada empresa pode pagar a Meta separadamente, ou posso pagar por todas em um só lugar?",
        a: "Cada empresa paga a Meta com a própria forma de pagamento, na própria conta do WhatsApp Business. Pagar a Meta em um só lugar por várias empresas exige uma linha de crédito de um Solution Partner. O Eccos é Tech Provider e hoje não oferece uma.",
      },
    ],
  },
  {
    id: "phone",
    title: "Seu número e o app do WhatsApp",
    items: [
      coexistence,
      {
        q: "A coexistência funciona no meu país?",
        a: "A coexistência funciona em todos os países em que a Meta a oferece; o Eccos não acrescenta nenhuma restrição própria. Se o seu número não for elegível, a tela de conexão avisa. O app precisa ser o WhatsApp Business (não o WhatsApp pessoal), versão 2.24.17 ou superior, e a Meta desconecta o número se o app ficar cerca de 14 dias sem ser aberto. As condições da Meta estão em https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users",
      },
      {
        q: "A Meta não deixa eu conectar meu número. O que posso fazer?",
        a: "A Meta recusa um número que ainda está vinculado a outro produto dela, e aponta um bloqueio de cada vez, então resolver um pode revelar o próximo. Os mais comuns: o número adicionado, sem verificação, em outra conta do WhatsApp Business (muitas vezes um app de teste de desenvolvedor); o agente Meta AI ativado no app; o número vinculado a uma Página do Facebook. Cada erro, com o código e os passos para resolver, está no guia de solução de problemas em https://docs.eccos.chat/connect-troubleshooting",
      },
      {
        q: "As mensagens que envio pelo celular ou pelo WhatsApp Web chegam ao meu sistema?",
        a: "Sim, em um número conectado com coexistência. O que a sua equipe envia pelo app WhatsApp Business, ou pelo WhatsApp Web vinculado a ele, chega ao seu sistema como um evento echo, então o seu software sabe quando alguém já respondeu à mão. As mensagens enviadas pelo WhatsApp para Windows não são espelhadas.",
      },
      ban,
      {
        q: "Se eu deixar de usar o Eccos, continuo com meu número e com o app?",
        a: "Sim. O número e a conta do WhatsApp Business pertencem à sua empresa. Se você sair, só a conexão da API pelo Eccos desaparece: o app continua funcionando no seu celular como antes, e nada precisa ser migrado nem registrado de novo. O histórico de conversas guardado no Eccos é apagado quando você encerra a conta, então exporte o que precisar antes.",
      },
    ],
  },
  {
    id: "api",
    title: "Enviar e receber a partir dos seus próprios sistemas",
    items: [
      {
        q: "Posso enviar mensagens do meu próprio servidor ou script?",
        a: "Sim. Qualquer programa que consiga fazer uma requisição HTTPS pode enviar: um script em Python, um servidor, um NAS ou uma ferramenta de automação. No console, abra Chaves de API (em Configuração, para um proprietário ou administrador) e crie uma chave. Seu programa então envia uma requisição POST à API do Eccos com essa chave e a mensagem. O guia, com um exemplo, está em https://docs.eccos.chat/sending-messages.",
      },
      {
        q: "Preciso de um VPS ou de um servidor público?",
        a: "Para enviar, não. Enviar é uma requisição HTTPS de saída, então funciona de qualquer máquina com acesso à internet, inclusive um computador ou um NAS no seu escritório. Para receber mensagens no seu sistema, você precisa de um endereço HTTPS público que o Eccos possa chamar. Se a sua máquina não for pública, um túnel como o Cloudflare Tunnel dá um endereço a ela. Para ler e responder às conversas à mão você não precisa de servidor nenhum: o console tem uma caixa de entrada.",
      },
      {
        q: "Posso receber mensagens no meu próprio endpoint HTTPS, e as requisições são assinadas?",
        a: "Sim. No console, em Webhooks, defina o seu endereço HTTPS e um segredo de assinatura. Toda requisição é assinada com esse segredo (HMAC-SHA256 do corpo), então o seu sistema pode conferir que ela vem do Eccos. Se o seu endpoint estiver fora do ar, o Eccos tenta de novo por cerca de uma hora, e você pode reenviar um lote que falhou pelo console. Os detalhes estão em https://docs.eccos.chat/webhooks.",
      },
      {
        q: "Existe limite de quantas mensagens posso enviar?",
        a: "O Eccos não limita o total de mensagens que você envia: são ilimitadas em todos os planos. A API envia até 60 mensagens por minuto por conta do WhatsApp Business por padrão, e o limite pode ser aumentado sob pedido. A Meta tem os próprios limites de quantos clientes você pode contatar primeiro, que crescem com a verificação e o uso.",
      },
      {
        q: "Várias pessoas podem usar um número, ou posso gerenciar várias empresas?",
        a: "Sim, as duas coisas. Você convida a sua equipe para um espaço de trabalho, com permissões diferentes, e todos leem e respondem às mesmas conversas no console, enquanto o celular segue funcionando com a coexistência. Para várias empresas, crie um espaço de trabalho por empresa: cada um vê só os próprios números, conversas e configurações, e você alterna entre eles no console. Cada espaço de trabalho tem a própria assinatura. Uma plataforma ou uma agência também pode ter os números de todos os seus clientes em uma única conta: https://docs.eccos.chat/platforms",
      },
    ],
  },
  {
    id: "privacy",
    title: "Dados e GDPR",
    items: [
      {
        q: "Vocês assinam um contrato de tratamento de dados conforme o artigo 28 do GDPR?",
        a: `Sim. No Eccos Cloud a sua empresa é a controladora dos dados e o Eccos é o operador, conforme o artigo 28 do GDPR. O contrato é o anexo dos termos de serviço e é aceito junto com eles: https://eccos.chat/terms`,
      },
      {
        q: "Onde meus dados ficam armazenados e quem mais os trata?",
        a: "O Eccos Cloud armazena os dados na jurisdição da União Europeia da Cloudflare. Os provedores que os tratam por nós são a Cloudflare (hospedagem), a Sentry (relatórios de erro, sem conteúdo de mensagens) e a Hetzner (um servidor de contingência na Alemanha que só repassa tráfego e não guarda nada). Toda mensagem também passa pela API do WhatsApp da Meta, que trata as mensagens nos próprios data centers, nos Estados Unidos por padrão; a sua empresa tem conta e contrato próprios com a Meta, então a Meta é o seu provedor, não um subprocessador do Eccos. A lista completa de subprocessadores e os prazos de retenção estão no anexo dos termos de serviço, em https://eccos.chat/terms.",
      },
      {
        q: "Por quanto tempo vocês guardam meus dados, e posso desligar o armazenamento?",
        a: "O histórico de conversas é guardado sem limite de tempo por padrão; em Configurações você pode fazer com que ele seja apagado automaticamente após um prazo, a partir de 30 dias. A cópia usada para entregar eventos ao seu sistema apaga o conteúdo das mensagens após 30 dias por padrão. Você também pode fazer o Eccos não guardar as suas conversas: um proprietário pode ativar “Somente reenvio” em Configurações. Não ficam guardados conversas, contatos nem arquivos, e o conteúdo de cada mensagem é apagado quando o seu servidor confirma o recebimento, ou depois de 72 horas. IDs, status, horários e códigos de erro ficam de 30 a 90 dias. Nesse modo não funcionam as transmissões, os envios agendados nem as conversas do console: https://docs.eccos.chat/relay-only. Você pode apagar os dados de um cliente a qualquer momento, por número de telefone.",
      },
    ],
  },
  {
    id: "self-host",
    title: "Hospedar por conta própria",
    items: [
      selfHost,
      {
        q: "Se eu migrar para a hospedagem própria depois, preciso registrar meus números de novo?",
        a: "Não. O número e a conta do WhatsApp Business continuam sendo seus, então você os conecta à sua própria instalação pelo seu próprio app da Meta, sem registrar o número de novo. Um número em coexistência precisa da versão para Cloudflare Workers e do seu app da Meta aprovado para isso. O histórico de conversas não se move sozinho: exporte-o do Eccos Cloud antes de sair. Os passos estão em https://eccos.chat/migrate.",
      },
      metaApp,
    ],
  },
];

export const pt: FullLocaleContent = {
  copy,
  faqPage,
  ui: {
    ogLocale: "pt_BR",
    langName: "Português",
    skip: "Pular para o conteúdo",
    primaryNav: "Navegação principal",
    howItWorks: "Como funciona",
    pricing: "Preços",
    runIt: "Como usar",
    yourData: "Seus dados",
    coexistence: "Coexistência",
    faq: "Perguntas",
    faqLong: "Perguntas frequentes",
    logIn: "Entrar",
    menu: "Menu",
    langLabel: "Idioma",
    theme: { label: "Tema", auto: "automático", light: "claro", dark: "escuro" },
    ogDescription:
      "Um ou cinquenta números, seus ou de seus clientes. Preço por número, sem cobrança do Eccos por mensagem. Hospede você mesmo ou deixe que a gente opere para você.",
    ogImageAlt: "Eccos, gateway de código aberto para WhatsApp",
    disclaimer:
      "O Eccos é um projeto independente e não tem afiliação, aval nem patrocínio da Meta Platforms. WhatsApp é uma marca da Meta.",
    product: "Produto",
    privacy: "Privacidade",
    terms: "Termos",
    dataDeletion: "Exclusão de dados",
    legalNotice: "Aviso legal",
    migration: "Migração",
    connect: "Contato",
    faqBand: {
      label: "Perguntas frequentes",
      headingPlain: "O que as pessoas perguntam ",
      headingPx: "antes de conectar",
      moreBefore: "Há mais respostas, sobre a API, a Meta e o GDPR, nas ",
      moreLink: "perguntas frequentes",
    },
  },
  landing: {
    title: "Eccos · gateway de código aberto para a API do WhatsApp Business",
    description:
      "Gateway de WhatsApp de código aberto sobre a API oficial do WhatsApp Business (Cloud API da Meta). Preço fixo por número conectado a partir de € 5 por mês, sem tarifa nem margem por mensagem, com coexistência com o app WhatsApp Business. Hospede você mesmo de graça ou deixe que a gente opere para você.",
  },
  faqPageText: {
    title: "Perguntas frequentes sobre o Eccos: preço, Meta, API e GDPR",
    description:
      "Respostas ao que se pergunta antes de contratar o Eccos: o que o preço inclui, o que a Meta cobra, quando você começa a pagar, a coexistência com o app WhatsApp Business, a API, os webhooks e o GDPR.",
    h1: "Perguntas frequentes",
    ledeBefore: "O que nos perguntam antes de conectar um número, agrupado por tema. Se a sua dúvida não estiver aqui, escreva para ",
    topics: "Temas",
  },
  pricingPage: {
    title: "Preços do Eccos: API do WhatsApp Business a partir de € 5 por número, sem custo por mensagem",
    description: `O Eccos Cloud custa ${eur(first.monthly)} por mês pelo primeiro número de WhatsApp, ${eur(monthlyPrice(5))} por cinco e ${eur(monthlyPrice(10))} por dez, com mensagens ilimitadas e sem margem sobre as tarifas da Meta. Hospedar você mesmo é grátis. Comparação com Twilio, 360dialog e a Cloud API usada diretamente.`,
    h1: "Preços do Eccos: a API do WhatsApp Business por número, sem custo por mensagem",
    lede: `O Eccos Cloud custa <strong>${eur(first.monthly)} por mês pelo primeiro número de WhatsApp</strong>, ${eur(monthlyPrice(5))} por cinco e ${eur(monthlyPrice(10))} por dez. As mensagens são ilimitadas em todos os planos: o Eccos não cobra tarifa por mensagem nem aplica margem sobre as tarifas da Meta, e a Meta cobra diretamente de cada empresa as próprias conversas. Hospedar você mesmo o mesmo código, com licença ${SITE.license}, é grátis.`,
    tariff: {
      h2: "A tarifa do Eccos Cloud",
      table: {
        label: "Tarifa do Eccos Cloud",
        head: ["Números conectados", "Por mês, sem IVA"],
        rows: [
          ["O primeiro número", eur(first.monthly)],
          ["Números 2 a 5", `+${eur(extra.monthly)} por número`],
          ["De 6 a 15 números", `${eur(mid.monthly)} fixos`],
          ["De 16 a 50 números", `${eur(high.monthly)} fixos`],
          ["Mais de 50", `${eur(high.monthly)} + ${eur(beyond.plusPerNumber)} por número a partir do 51º`],
          ["Mensagens", "Ilimitadas, em todos os planos"],
        ],
      },
      note: "A única métrica é o número conectado. Mensagens recebidas, enviadas, templates, mídia e as respostas que a equipe digita no celular não são contadas.",
    },
    examples: {
      h2: "Quanto você paga conforme os seus números",
      table: {
        label: "Exemplos de preço",
        head: ["Números de WhatsApp", "Eccos Cloud por mês"],
        rows: [1, 3, 5, 10, 30, 60].map((n) => [String(n), eur(monthlyPrice(n))]),
      },
    },
    meta: {
      h2: "O que você paga à Meta",
      html: "As tarifas do WhatsApp são cobradas pela Meta, não pelo Eccos. Cada empresa conecta a própria conta do WhatsApp Business com a própria forma de pagamento, e a Meta cobra as mensagens de template por país e categoria (marketing, utilidade, autenticação). As respostas dentro da janela de atendimento de 24 horas são gratuitas até 1.000 por número ao mês; a partir daí a Meta cobra. O Eccos é Tech Provider, e a Meta não permite que Tech Providers cobrem pelo uso de mensagens: por isso aqui não há medidor, nem margem, nem saldo para recarregar.",
    },
    compare: {
      h2: "Comparado com outras formas de usar a API do WhatsApp Business",
      table: {
        label: "Comparação de preços",
        head: ["Opção", "Taxa do provedor", "Dez números, 20.000 mensagens por mês"],
        rows: [
          ["Eccos Cloud", `${eur(first.monthly)} pelo primeiro número, por faixas depois; sem tarifa por mensagem`, eur(monthlyPrice(10))],
          ["Eccos hospedado por você", "Grátis (MIT); você paga a própria infraestrutura", "€ 0 para o Eccos"],
          ["Cloud API da Meta, direta", "Sem taxa; você constrói e opera a integração", "€ 0 em taxas"],
          ["360dialog", `${eur(MARKET.dialog360.perNumberEur)} por número ao mês, sem margem por mensagem`, eur(MARKET.dialog360.perNumberEur * 10)],
          ["Twilio", `US$ ${usdPerMessage} por mensagem, recebida ou enviada, sem taxa fixa`, `US$ ${usdTwilioTotal}`],
        ],
      },
      html: `Preços de tabela lidos na página de preços de cada provedor (<a href="${MARKET.dialog360.source}" rel="noreferrer">360dialog</a>, <a href="${MARKET.twilio.source}" rel="noreferrer">Twilio</a>) em ${verified}; em todos os casos as tarifas da Meta são à parte. O preço não é tudo: 360dialog e Twilio são empresas com equipes de suporte e acordos de nível de serviço, e o Eccos é um projeto de código aberto operado por uma pessoa só. O que o Eccos oferece em troca é preço por número, <a href="/pt/coexistence">coexistência com o app WhatsApp Business</a>, armazenamento na jurisdição da União Europeia da Cloudflare e uma <a href="/migrate">saída documentada para o seu próprio servidor</a>.`,
    },
    selfHost: {
      h2: "Quanto custa hospedar por conta própria",
      html: `Nada para o Eccos: o código é o mesmo e a licença é ${SITE.license}. Na Cloudflare você paga o plano Workers de US$ 5 por mês que os Durable Objects exigem, e até cerca de meio milhão de eventos por mês essa cota é a conta inteira. Há também o binário do Bun, ou o Docker, para qualquer servidor: um gateway menor para um só número, que envia, recebe e reenvia, sem console. Hospedando por conta própria, você traz o seu app da Meta; no Eccos Cloud você usa o nosso, já aprovado. O código e os guias estão no <a href="${SITE.repo}" rel="noreferrer">GitHub</a>.`,
    },
    pay: {
      h2: "Quando você paga e como cancelar",
      html: `Conecte seu número primeiro e pague só quando ele funcionar. Você cria a conta e conecta o primeiro número sem cartão. Ele funciona quando a primeira mensagem dele é entregue ou o seu software recebe a primeira mensagem vinda do Eccos, e a partir daí você tem ${setupHours} horas para terminar a configuração e assinar; se não fizer isso, o número fica em pausa até você assinar. Se ele nunca funcionar, você nunca paga. Um número que não começou a funcionar ${pauseDays} dias depois de conectado fica em pausa, com um aviso dois dias antes. Um segundo número exige a assinatura. Você pode cancelar quando quiser, com efeito no fim do período pago. O pagamento e as notas ficam por conta da Creem, como merchant of record. As condições completas estão nos <a href="/terms">termos</a>.`,
      cta: "Criar sua conta",
    },
  },
  coexistencePage: {
    title: "Coexistência no WhatsApp: o app Business e a API no mesmo número — Eccos",
    description: `O que é a coexistência no WhatsApp, como conectar à API oficial um número que você já usa no app WhatsApp Business sem tirá-lo do celular, o que o seu backend recebe e os limites que a Meta impõe. Com o Eccos, a partir de ${eur(price)} por mês por número.`,
    h1: "Coexistência no WhatsApp: o app Business e a API no mesmo número",
    lede: `A coexistência no WhatsApp (<em>coexistence</em>) é a forma oficial da Meta de conectar à API do WhatsApp Business (a Cloud API) um número que já é usado no app WhatsApp Business, <strong>sem tirá-lo do celular</strong>. A equipe continua respondendo à mão pelo app, o seu software envia e recebe pela API nesse mesmo número, e o Eccos reenvia ao seu backend os dois lados da conversa. O Eccos oferece coexistência em todos os planos, a partir de ${eur(price)} por mês por número, e também hospedado por você na Cloudflare Workers.`,
    sections: [
      {
        h2: "Como conectar um número com coexistência no Eccos",
        items: [
          `Crie sua conta em <a href="${SITE.signup}">app.eccos.chat</a> e abra <strong>Números</strong>.`,
          `Conecte o número com o Embedded Signup da Meta e escolha <strong>"No WhatsApp Business"</strong>. A outra opção, para números novos, tira do app um número que hoje esteja no WhatsApp.`,
          "O Eccos pede à Meta a sincronização dos contatos e do histórico de conversas dentro das 24 horas que a Meta dá para isso, e os guarda junto com o resto das suas conversas.",
          "Em <strong>Webhooks</strong>, informe a URL do seu backend. A partir daí ele recebe todos os eventos do número, assinados com HMAC e com novas tentativas.",
        ],
        paras: [
          "A empresa não precisa criar um app na Meta nem ser Tech Provider: ela usa o app do Eccos, que a Meta já revisou e aprovou. Hospedando o Eccos por conta própria, o app da Meta e essa aprovação são seus.",
        ],
      },
      {
        h2: "O que o seu backend recebe",
        items: [
          "<strong>As mensagens dos clientes</strong>, como em qualquer número da API.",
          "<strong>O que a equipe digita no celular</strong>: o texto chega como evento <code>echo</code> e o restante (fotos, áudios, documentos, botões tocados, edições e mensagens apagadas) como <code>message_echo</code>.",
          "<strong>Os estados de entrega e leitura</strong>, inclusive das mensagens enviadas pelo app.",
        ],
        paras: [
          'Assim o seu sistema vê a conversa inteira, e não só o que ele enviou: pode deixar de mandar um lembrete se a recepção já respondeu à mão. O formato de cada evento está na <a href="https://docs.eccos.chat/event-reference">referência de eventos</a>.',
        ],
      },
      {
        h2: "Requisitos e limites impostos pela Meta",
        items: [
          "Precisa ser o app <strong>WhatsApp Business</strong>, versão 2.24.17 ou superior. O WhatsApp pessoal não serve.",
          "Um número em coexistência tem uma vazão fixa de <strong>20 mensagens por segundo</strong> pela API.",
          "O histórico das conversas individuais é sincronizado dos últimos <strong>180 dias</strong>; os arquivos de mídia, só dos últimos 14 dias. Os grupos não são sincronizados.",
          "No app, as mensagens temporárias, as de visualização única e a localização em tempo real são desativadas, e as listas de transmissão passam a ser somente leitura.",
          "É preciso abrir o app no celular principal de vez em quando: a Meta desconecta o número depois de cerca de 14 dias sem atividade.",
          "As mensagens enviadas pelo app continuam gratuitas; as enviadas pela API são pagas à Meta com as tarifas da Cloud API.",
        ],
        paras: [
          `Essas são condições da Meta, iguais com qualquer provedor, tiradas da <a href="${metaDoc}" rel="noreferrer">documentação de coexistência</a> dela em 16 de novembro de 2026.`,
        ],
      },
      {
        h2: "Quanto custa",
        paras: [
          `No Eccos Cloud, ${eur(price)} por mês pelo primeiro número e menos por cada um adicional, com mensagens ilimitadas: as respostas que a equipe digita no celular não são contadas nem cobradas. A tarifa completa está em <a href="/pt/pricing">preços</a>. Como isso fica diante dos outros provedores está no <a href="/pt/coexistence-providers">comparativo</a>.`,
        ],
        cta: "Criar sua conta",
      },
    ],
  },
  providersPage: {
    title: "Provedores de coexistência no WhatsApp: comparativo de preços e limites",
    description: `Nove provedores, e a Meta diretamente, para usar a API do WhatsApp em um número que continua no seu celular. Preços de tabela lidos na página de cada um em ${verified}, para que serve cada um e o que verificar antes.`,
    h1: "Provedores de coexistência no WhatsApp, comparados",
    lede: `Para conectar o WhatsApp ao seu próprio CRM ou aplicativo <strong>e continuar respondendo pelo app WhatsApp Business</strong>, você precisa de um provedor que ofereça <a href="/pt/coexistence">coexistência</a>. De um a cinco números, o mais barato que encontramos é o kirim.dev. O Eccos custa ${eur(first.monthly)} pelo primeiro número, é de código aberto e pode ir para o seu próprio servidor. O Eccos é feito por nós, então confira a gente também: os links das fontes estão abaixo da tabela.`,
    table: {
      label: "Comparativo de provedores de coexistência no WhatsApp",
      head: ["Provedor", "Um número, por mês", "Cinco números, por mês", "Tarifa do provedor por mensagem", "Vale saber"],
      rows: [
        ["Eccos Cloud", eur(first.monthly), eur(monthlyPrice(5)), "Nenhuma", "Código aberto, com um guia para levá-lo ao seu servidor. É mantido por uma só pessoa"],
        ["kirim.dev", usd(MARKET.kirim.oneUsd), usd(MARKET.kirim.fiveUsd), "Nenhuma", "O menor preço desta tabela de um a cinco números"],
        ["easyCoexistence", usd(MARKET.easyCoexistence.perNumberUsd), usd(MARKET.easyCoexistence.perNumberUsd * 5), "Nenhuma", "Conecta outros canais também"],
        ["Dualhook", usd(MARKET.dualhook.oneUsd), usd(MARKET.dualhook.fiveUsd), "Nenhuma", "A Meta envia as mensagens direto ao seu servidor. Não guarda nenhuma"],
        ["WAIA Connect", usd(MARKET.waia.oneUsd), usd(MARKET.waia.fiveUsd), "Nenhuma", "14 dias de teste sem cartão"],
        ["Kapso", "US$ 0, até 2.000 mensagens", usd(MARKET.kapso.fiveUsd), "Nenhuma dentro das mensagens do plano", "Inclui caixa de entrada para a equipe e agentes de IA"],
        ["360dialog", eur(MARKET.dialog360.perNumberEur), eur(MARKET.dialog360.perNumberEur * 5), "Nenhuma", "Suporte 24/7 com compromisso de primeira resposta"],
        ["Telnyx", "Sem mensalidade fixa", "Sem mensalidade fixa", usd(MARKET.telnyx.perMessageUsd), "Você paga pelo uso"],
        ["Twilio", "Sem mensalidade fixa", "Sem mensalidade fixa", usd(MARKET.twilio.perMessageUsd), "O guia de cadastro pede para excluir antes a conta do WhatsApp: não serve se você quer manter o app"],
        ["Meta diretamente", "Sem mensalidade fixa", "Sem mensalidade fixa", "Nenhuma", "Você mesmo precisa ser Solution Partner ou Tech Provider"],
      ],
    },
    note: `Preços sem impostos, na moeda que cada provedor publica, lidos em ${verified}: <a href="${MARKET.kirim.source}" rel="noreferrer">kirim.dev</a>, <a href="${MARKET.easyCoexistence.source}" rel="noreferrer">easyCoexistence</a>, <a href="${MARKET.dualhook.source}" rel="noreferrer">Dualhook</a>, <a href="${MARKET.waia.source}" rel="noreferrer">WAIA Connect</a>, <a href="${MARKET.kapso.source}" rel="noreferrer">Kapso</a>, <a href="${MARKET.dialog360.source}" rel="noreferrer">360dialog</a>, <a href="${MARKET.telnyx.source}" rel="noreferrer">Telnyx</a>, <a href="${MARKET.twilio.source}" rel="noreferrer">Twilio</a> e o seu <a href="${MARKET.twilioSignUp}" rel="noreferrer">guia de cadastro</a>. O que a Meta cobra pelas mensagens é à parte com todos.`,
    sections: [
      {
        h2: "Qual serve para você",
        items: [
          "<strong>O menor preço para poucos números</strong>: kirim.dev.",
          `<strong>Código aberto, dados guardados na UE e saída para o seu próprio servidor</strong>: Eccos. De seis a quinze números, custa ${eur(mid.monthly)} no total.`,
          "<strong>Nenhuma cópia das suas mensagens no provedor</strong>: Dualhook, ou Eccos com o modo <a href=\"https://docs.eccos.chat/relay-only\">somente reenvio</a> ativado.",
          "<strong>Uma empresa com equipe de suporte por trás</strong>: 360dialog.",
          "<strong>Caixa de entrada e agentes de IA prontos para usar</strong>: Kapso.",
        ],
        paras: [],
      },
      {
        h2: "O que perguntar a qualquer provedor antes de conectar",
        items: [
          "O que a sua equipe digita no celular chega ao seu webhook? Sem isso, o seu CRM só vê metade da conversa.",
          "Ele importa o histórico de conversas? A Meta só permite isso nas primeiras 24 horas depois de conectar.",
          "O que ele guarda, onde e por quanto tempo?",
          "Como você sai, e o que perde ao sair?",
          "Quem responde quando algo falha, e em quanto tempo?",
        ],
        paras: [
          "Os limites impostos pela Meta são os mesmos com todos. Eles estão na <a href=\"/pt/coexistence\">página de coexistência</a>.",
        ],
      },
      {
        h2: "Teste com o seu número",
        paras: [
          "Você conecta o primeiro número ao Eccos sem cartão e só paga quando ele funcionar. Se o seu CRM está no Supabase, há um <a href=\"https://docs.eccos.chat/supabase\">guia passo a passo</a> com o código, em inglês.",
        ],
        cta: "Criar sua conta",
      },
    ],
  },
};
