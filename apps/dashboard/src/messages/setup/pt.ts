import { plural } from "../../i18n/format";
import type { SetupCopy } from "./en";

export const pt: SetupCopy = {
  page: { title: "Configure o WhatsApp", kicker: "Primeiros passos" },
  done: "Concluído",
  continueToConsole: "Continuar para o console",
  copyLabels: { copy: "Copiar", copied: "Copiado", failed: "Falha ao copiar" },

  sample: { message: "Olá, isto é um teste", reply: "Olá! Recebemos sua mensagem." },

  window: {
    dateLocale: "pt-BR",
    units: { day: "d", hour: "h", minute: "min" },
    left: (count: string) => `faltam ${count}`,
    days: (n: number) => plural("pt", n, { one: `${n} dia`, other: `${n} dias` }),
    earlyAccess: (days: string) => `O acesso antecipado termina em ${days}. Assine para continuar enviando.`,
    at: (date: string, time: string) => `${date} às ${time}`,
    stripEarly: "Acesso antecipado",
    stripWindow: "Período de configuração",
    subscribeNow: "Assine agora para evitar uma pausa.",
    pausesOn: (when: string) => `Envio e encaminhamento pausam em ${when}.`,
    pausesUnless: (when: string) => `Envio e encaminhamento pausam em ${when} se você não assinar.`,
    startSubscription: "Iniciar assinatura",
  },

  paused: {
    title: "Assine para retomar e depois teste",
    body: "O envio e o encaminhamento estão pausados, então um teste ao vivo ainda não pode passar. Quando a assinatura estiver ativa, volte aqui e teste sua configuração.",
  },

  goal: {
    connected: "Conectado",
    title: "Seu número está conectado. O que você quer fazer primeiro?",
    intro: "Escolha uma opção para começar. As outras você pode adicionar depois.",
    notSure: "Não tem certeza? Comece pela primeira. Leva um minuto.",
    choices: {
      inbox: { title: "Só responder pelo Eccos", detail: "Leia e responda às suas conversas de WhatsApp aqui, de qualquer computador. Não há mais nada para configurar." },
      tool: { title: "Conectar à minha ferramenta", detail: "Cada nova mensagem vai para o Make, n8n, Zapier ou seu próprio sistema, no momento em que chega." },
      software: { title: "Enviar do meu software", detail: "Seu programa envia mensagens de WhatsApp pelo Eccos. Melhor com um desenvolvedor por perto." },
    },
  },

  pick: {
    title: "Qual ferramenta deve receber suas mensagens?",
    intro: "Vamos mostrar os cliques exatos para ela.",
    later: "Você pode trocar de ferramenta depois, em Webhooks.",
    otherTitle: "Meu próprio sistema ou outra ferramenta",
  },

  guides: {
    make: {
      name: "Make",
      nameCap: "Make",
      detail: "Você monta cenários juntando blocos, sem código.",
      owner: "cenário",
      steps: [
        { text: "No Make, crie um novo cenário." },
        { text: "Adicione o módulo chamado **Webhooks** e escolha **Custom webhook**." },
        {
          text: "Clique em **Add**, dê qualquer nome e clique em **Copy address to clipboard**.",
          note: "O Make mostra um link que começa com `https://hook`. Esse link é o endereço.",
        },
      ],
      listen: "Deixe o Make aberto e clique em **Run once** para ele ficar escutando.",
      fix: "No Make, confira se o cenário está ativado ou clique em **Run once**.",
    },
    n8n: {
      name: "n8n",
      nameCap: "n8n",
      detail: "Você monta fluxos de trabalho, na nuvem ou no seu próprio servidor.",
      owner: "fluxo de trabalho",
      steps: [
        { text: "No n8n, crie um novo fluxo de trabalho." },
        { text: "Adicione o gatilho **Webhook** e defina o método HTTP como **POST**." },
        { text: "Copie a **Production URL** dele.", note: "Depois ative o fluxo de trabalho, para o endereço responder." },
      ],
      listen: "Deixe o fluxo de trabalho ativado para ele ficar escutando.",
      fix: "No n8n, confira se o fluxo de trabalho está ativado e se você copiou a **Production URL**.",
    },
    zapier: {
      name: "Zapier",
      nameCap: "Zapier",
      detail: "Você monta Zaps que ligam seus aplicativos.",
      owner: "Zap",
      steps: [
        { text: "No Zapier, crie um novo Zap." },
        { text: "Como gatilho, escolha **Webhooks by Zapier** e depois **Catch Hook**." },
        { text: "Clique em **Continue** e copie a URL do webhook.", note: "Ela começa com `https://hooks.zapier.com`." },
      ],
      listen: "Deixe o Zapier aberto em **Test trigger**.",
      fix: "No Zapier, confira se o Zap está publicado ou abra de novo o teste do gatilho.",
    },
    other: {
      name: "seu sistema",
      nameCap: "Seu sistema",
      detail: "Qualquer coisa que consiga receber dados em um endereço web. Seu desenvolvedor saberá.",
      owner: "sistema",
      steps: [
        { text: "Peça ao seu desenvolvedor o endereço web onde seu sistema recebe dados." },
        { text: "Ele precisa aceitar um POST com JSON e responder com status 2xx." },
      ],
      listen: "Seu sistema precisa estar em execução e acessível pela internet.",
      fix: "Confira se seu sistema está em execução e responde a um POST nesse endereço.",
    },
  },

  address: {
    title: (name: string | null) => (name ? `Pegue o endereço do seu webhook em ${name}` : "Pegue o endereço do seu webhook"),
    whatIs: "O que é o endereço de um webhook?",
    whatIsBody: (owner: string) =>
      `Um link web que pertence ao seu ${owner}. O Eccos envia a esse link cada nova mensagem de WhatsApp, no momento em que ela chega.`,
    paste: "Cole o endereço aqui.",
    hint: "Ele deve começar com https://",
    failed: "Não conseguimos salvar esse endereço. Confira se é o link completo e tente de novo.",
    save: "Salvar e testar",
  },

  key: {
    title: "Crie sua chave de API",
    whatIs: "O que é uma chave de API?",
    whatIsBody:
      "Uma senha para o seu software. Com ela, seu programa pode enviar mensagens de WhatsApp pelo Eccos. Mantenha em segredo, como a senha do banco.",
    nameLabel: "Dê um nome a ela, para reconhecê-la depois",
    namePlaceholder: "Sistema de reservas",
    nameHint: "Por exemplo, o nome do programa que vai usá-la.",
    failed: "Não conseguimos criar a chave. Tente de novo em instantes.",
    create: "Criar chave",
  },

  send: {
    title: "Envie um teste para o seu próprio celular",
    intro: "Três passos. Quando a mensagem chegar ao seu celular, sua configuração estará completa.",
    copyKey: "Copie sua chave agora.",
    onlyOnce: "Só a mostramos uma vez.",
    phone: "Digite o número do seu próprio celular, com o código do país.",
    example: "Cole este exemplo em um terminal ou passe para o seu desenvolvedor.",
    copyExample: "Copiar exemplo",
    sampleNote: "Ele envia a mensagem de exemplo da Meta, Hello World.",
    notDelivered: (reason: string | null) => `A Meta não entregou a mensagem${reason ? `: ${reason}` : ""}. Confira o número e envie de novo.`,
    waiting: "Aguardando a mensagem chegar ao seu celular",
    failed: "Não conseguimos enviar o teste. Tente de novo em instantes.",
    sendHere: "Sem terminal? Envie daqui",
  },

  inbox: {
    title: "Envie um WhatsApp para o seu próprio número",
    intro: "Escaneie o código com outro celular, o seu ou o de um colega. Sua mensagem aparece aqui em alguns segundos.",
    chatTitle: "Sua mensagem",
    chatPlaceholder: "Sua mensagem vai aparecer aqui",
    waitingBold: "Aguardando sua mensagem.",
    waitingRest: "Esta página se atualiza sozinha.",
    skip: "Pular o teste e abrir a caixa de entrada",
    arrivedTitle: "Chegou. Agora responda.",
    arrivedIntro: "Quando sua resposta chegar ao celular, sua configuração estará completa.",
    stepArrived: "Mensagem recebida",
    stepAnswer: "Você responde",
    stepAnswerNote: "A resposta está pronta à direita. Envie como está ou escreva a sua.",
    stepReached: "Sua resposta chega ao celular",
    notDelivered: (reason: string | null) => `A Meta não entregou a resposta${reason ? `: ${reason}` : ""}. Tente de novo pela caixa de entrada.`,
    waitingConfirm: "Aguardando o celular confirmar que recebeu sua resposta.",
    fromInbox: "Responder pela caixa de entrada",
    replyLabel: "Sua resposta",
    sendReply: "Enviar resposta",
    replyHint: "Você pode mudar o texto. É uma mensagem real.",
    replyFailed: "Não conseguimos enviar a resposta. Tente de novo em instantes.",
  },

  test: {
    notReceived: "Ainda não recebida",
    unreachableTitle: "Não conseguimos acessar esse endereço",
    unreachableBody: (owner: string) => `Confira se está correto e se o seu ${owner} está ativado. Sua mensagem está segura no Eccos.`,
    refusedTitle: (name: string) => `Sua mensagem chegou, mas ${name} não a aceitou`,
    refusedBody: (nameCap: string, status: number | null, owner: string) =>
      `${nameCap} respondeu com um erro (${status}). O mais comum é o endereço ter sido copiado incompleto ou o ${owner} estar desativado. Sua mensagem está segura no Eccos.`,
    noAnswer: "O endereço não respondeu",
    answered: (nameCap: string, status: number | null) => `${nameCap} respondeu ${status}`,
    whatToDo: "O que fazer",
    copyAgain: (name: string | null) => (name ? `Copie o endereço de novo em ${name} e cole aqui.` : "Confira o endereço com o seu desenvolvedor e cole aqui."),
    copyAgainNote: "Confira se não falta nada no final.",
    changeAddress: "Mudar o endereço",
    tryAgain: "Tentar de novo",
    nowTitle: "Agora envie um WhatsApp para o seu número",
    nowIntro: (name: string) => `Escaneie o código com outro celular e toque em enviar. Mostramos aqui o momento em que ${name} o recebe.`,
    live: "Ao vivo",
    saved: "Endereço salvo",
    messageArrived: "Mensagem recebida",
    waitingMessage: "Aguardando uma mensagem no seu número",
    confirms: (nameCap: string) => `${nameCap} confirma que recebeu`,
    completes: "Isso completa a sua configuração.",
    arrivedLine: (name: string) => `Mensagem recebida. Aguardando ${name} responder.`,
    updates: "Esta página se atualiza sozinha.",
    fallbackChat: "Sua mensagem",
    fallbackText: "Mensagem",
  },

  selfTest: {
    qr: (phone: string) => `Código QR que abre uma conversa de WhatsApp com ${phone}`,
    point: "Aponte a câmera de qualquer celular para cá. O WhatsApp abre com a mensagem pronta. Toque em enviar.",
    orType: "Ou digite você mesmo",
    otherPhone: "Use um celular diferente do que tem este número.",
  },

  chat: { label: "A conversa, como o WhatsApp mostra" },

  proof: {
    delivered: (who: string, time: string) => `Entregue para ${who} às \`${time}\`.`,
    received: (who: string, time: string) => `Recebido de ${who} às \`${time}\`.`,
    accepted: (nameCap: string, time: string) => `${nameCap} aceitou às \`${time}\`.`,
  },

  paywall: {
    title: "Funciona. Seu número está ativo no Eccos.",
    itWorks: "Funciona",
    theProof: "A prova",
    keepRunning: "Mantenha funcionando",
    price: (euros: number) => `${euros} € por mês`,
    priceFor: (numbers: number) => (numbers > 1 ? `pelos seus ${numbers} números, + IVA` : "por este número, + IVA"),
    bullets: ["O Eccos nunca cobra por mensagem.", "Cada número extra soma 3 € por mês.", "Cancele quando quiser. Seu número continua seu."],
    start: (euros: number) => `Iniciar assinatura · ${euros} €/mês`,
    askAdmin: "Peça a um proprietário ou admin deste espaço de trabalho para iniciar a assinatura.",
    notReady: (count: string) =>
      `Ainda não está pronto? Seu período de configuração termina em ${count}. Depois, o envio para e as mensagens não são encaminhadas até você assinar. Nada é apagado.`,
  },
};
