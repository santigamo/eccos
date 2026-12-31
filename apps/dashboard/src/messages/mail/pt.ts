import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";
import type { MailCopy } from "./en";

/** Portuguese is Brazil's. The funnel emails are Santi's own notes: short, cordial, concrete. */
export const pt: MailCopy = {
  founder: "Fundador do Eccos",
  fallbackName: "pessoal",
  moment: (day, time) => `${day} às ${time}`,
  yourNumber: "seu número",

  twoFactorChange: {
    enabled: "A verificação em duas etapas foi ativada.",
    disabled: "A verificação em duas etapas foi desativada.",
    "backup-codes": "Novos códigos de backup foram gerados, e os antigos não funcionam mais.",
  },

  funnel: {
    firstMessage: {
      webhook: (time) => `Sua primeira mensagem chegou hoje à sua ferramenta pelo Eccos, às ${time}.`,
      outbound: (time) => `Sua primeira mensagem passou hoje pelo Eccos, às ${time}.`,
    },
    pausedOpening: {
      windowEnded: (time, phone) => `Seu período de configuração terminou hoje às ${time}, então ${phone} está pausado.`,
      neverActivated: (phone) => `Nenhuma mensagem passou por ${phone} nos 14 dias desde que você o conectou, então ele está pausado.`,
    },
    recovery: {
      saw: "Vi que seu número não chegou a ser conectado.",
      causes: {
        "3441067": "Parece que outro provedor de WhatsApp ainda está com ele. Normalmente, quando ele o libera, o número conecta na tentativa seguinte.",
        "3441069": "Parece que o número ainda está em uso no app normal do WhatsApp. Normalmente, quando ele fica livre lá, conecta na tentativa seguinte.",
        "3441075": "Parece que a Meta pediu o PIN de 6 dígitos que protege o número. Normalmente, com o PIN em mãos, conecta na tentativa seguinte.",
        "1690114": "Parece que a Meta não quis criar outro portfólio empresarial para sua conta do Facebook. Normalmente, escolhendo o que você já tem, conecta na próxima tentativa.",
      },
    },
    alert: {
      situation: {
        send_blocked: (phone, code) => `A Meta está recusando as mensagens que ${phone} envia${code ? ` (erro #${code})` : ""}, então nada do que você envia pelo Eccos está saindo.`,
        access_denied: (phone) =>
          `A Meta responde às mensagens que ${phone} envia com "Access denied" (#131005), e não parece a restrição de 24 horas do app WhatsApp Business.`,
        webhook_failing: (phone) => `O endereço da sua ferramenta continua recusando as mensagens que o Eccos reenvia de ${phone}. Elas estão guardadas.`,
        waba_disconnected: (phone, code) =>
          code === "coexistence_lapsed"
            ? `${phone} saiu da API do WhatsApp Cloud, provavelmente porque o app WhatsApp Business ficou dias sem ser aberto. Abra o app WhatsApp Business ou reconecte o número no Eccos para continuar.`
            : `${phone} não está mais conectado ao Eccos, então não entram nem saem mensagens.`,
        connect_failed: (_phone, code) => `A Meta interrompeu suas duas últimas tentativas de conectar um número${code ? ` (erro #${code})` : ""}.`,
      },
      action: {
        send_blocked: "Os passos para resolver na Meta estão no seu número, no Eccos.",
        access_denied: "Muitas vezes a forma de pagamento da conta ainda está ligada a um provedor anterior. As mensagens com falha estão no Eccos.",
        webhook_failing: "Quando ela voltar a responder, você pode reenviá-las pelo Eccos.",
        waba_disconnected: "Conectá-lo de novo leva uns dois minutos.",
        connect_failed: "Tente de novo em Números no Eccos: se a Meta mostrar o erro de novo, o Eccos mostra como resolver.",
      },
      owner: (name, id) => `Corrija a cobrança no portfólio ${name ? `${name} (ID ${id})` : `com ID ${id}`}, o dono desta conta do WhatsApp.`,
    },
  },

  account: {
    greeting: "Olá {{name}},",
    pasteLink: "Se o botão não funcionar, cole isto no seu navegador:",
    invitedBy: "Convite de",
    tagline: "Eccos &middot; a API oficial do WhatsApp Cloud, em infraestrutura que é sua.",
  },

  accountTemplates: {
    "verify-email": {
      subject: "Verifique seu e-mail do Eccos",
      title: "Verifique seu e-mail do Eccos",
      preheader: `Confirme este endereço para concluir a configuração da sua conta do Eccos. O link vale por ${AUTH_LINK_EXPIRY.pt}.`,
      heading: "Verifique seu e-mail",
      intro: `Confirme este endereço para concluir a configuração da sua conta do Eccos. O link abaixo vale por ${AUTH_LINK_EXPIRY.pt}.`,
      button: "Verificar meu e-mail",
      notice: "Se você não se cadastrou no Eccos, ignore este e-mail. A conta não pode ser usada sem esta confirmação.",
      text: `ECCOS

Olá {{name}},

Confirme este endereço para concluir a configuração da sua conta do
Eccos. O link abaixo vale por ${AUTH_LINK_EXPIRY.pt}.

{{url}}

Se você não se cadastrou no Eccos, ignore este e-mail. A conta não pode
ser usada sem esta confirmação.

Eccos: a API oficial do WhatsApp Cloud, em infraestrutura que é sua.
`,
    },
    "reset-password": {
      subject: "Redefina sua senha do Eccos",
      title: "Redefina sua senha do Eccos",
      preheader: `Escolha uma nova senha para sua conta do Eccos. O link vale por ${AUTH_LINK_EXPIRY.pt}.`,
      heading: "Redefina sua senha",
      intro: `Alguém pediu para redefinir a senha da sua conta do Eccos. Se foi você, escolha uma nova com o link abaixo: ele vale por ${AUTH_LINK_EXPIRY.pt}.`,
      button: "Escolher uma nova senha",
      notice: "Se não foi você que pediu, ignore este e-mail. Sua senha continua a mesma.",
      text: `ECCOS

Olá {{name}},

Alguém pediu para redefinir a senha da sua conta do Eccos. Se foi você,
escolha uma nova com o link abaixo: ele vale por ${AUTH_LINK_EXPIRY.pt}.

{{url}}

Se não foi você que pediu, ignore este e-mail. Sua senha continua a
mesma.

Eccos: a API oficial do WhatsApp Cloud, em infraestrutura que é sua.
`,
    },
    "invite-member": {
      subject: "{{inviter_name}} convidou você para {{workspace}} no Eccos",
      title: "Você foi convidado para um espaço de trabalho no Eccos",
      preheader: "{{inviter_name}} convidou você para o espaço de trabalho {{workspace}} no Eccos.",
      heading: "{{inviter_name}} convidou você para {{workspace}}",
      intro: "O Eccos é o console de operador da API oficial do WhatsApp Cloud. Ao aceitar o convite, você terá acesso ao espaço de trabalho {{workspace}}.",
      button: "Aceitar o convite",
      extra: "Para aceitar, você precisa de uma conta do Eccos com este endereço de e-mail. Você pode criá-la na mesma página.",
      notice: "Se você não conhece {{inviter_name}}, ignore este e-mail. Nada acontece até que o convite seja aceito.",
      text: `ECCOS

{{inviter_name}} convidou você para {{workspace}}

O Eccos é o console de operador da API oficial do WhatsApp Cloud.
Ao aceitar o convite, você terá acesso ao espaço de trabalho {{workspace}}.

CONVITE DE
{{inviter_name}}
{{inviter_email}}

Aceitar o convite:
{{accept_url}}

Para aceitar, você precisa de uma conta do Eccos com este endereço de
e-mail. Você pode criá-la na mesma página.

Se você não conhece {{inviter_name}}, ignore este e-mail. Nada acontece
até que o convite seja aceito.

Eccos: a API oficial do WhatsApp Cloud, em infraestrutura que é sua.
`,
    },
    "two-factor-code": {
      subject: "Seu código para configurar a verificação em duas etapas",
      title: "Seu código para configurar a verificação em duas etapas",
      preheader: "Seu código para configurar a verificação em duas etapas. Vale por 10 minutos.",
      heading: "Configure a verificação em duas etapas",
      intro: "Use este código para configurar a verificação em duas etapas na sua conta do Eccos. Ele vale por 10 minutos e funciona uma única vez.",
      notice: "Se não foi você que pediu, alguém pode conhecer sua senha. Troque-a e escreva para santi@eccos.chat.",
      text: `ECCOS

Olá {{name}},

Use este código para configurar a verificação em duas etapas na sua conta do Eccos:

{{code}}

Ele vale por 10 minutos e funciona uma única vez.

Se não foi você que pediu, alguém pode conhecer sua senha. Troque-a e
escreva para santi@eccos.chat.

Eccos: a API oficial do WhatsApp Cloud, em infraestrutura que é sua.
`,
    },
    "two-factor-changed": {
      subject: "A verificação em duas etapas da sua conta do Eccos mudou",
      title: "A verificação em duas etapas da sua conta do Eccos mudou",
      preheader: "Uma alteração na verificação em duas etapas da sua conta do Eccos.",
      heading: "A verificação em duas etapas mudou",
      intro: "{{change}}",
      notice: "Se foi você, não precisa fazer nada. Se não foi, redefina sua senha e escreva para santi@eccos.chat.",
      text: `ECCOS

Olá {{name}},

{{change}}

Se foi você, não precisa fazer nada. Se não foi, redefina sua senha e
escreva para santi@eccos.chat.

Eccos: a API oficial do WhatsApp Cloud, em infraestrutura que é sua.
`,
    },
  },

  templates: {
    "funnel-recovery": {
      subject: "Teve algum problema para conectar seu número?",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "Sou o Santi, criei o Eccos. Obrigado por experimentar 😄" },
        {
          p: "{{situation}} Você pode [retomar de onde parou]({{url}}) quando quiser.",
          text: "{{situation}} Você pode retomar de onde parou quando quiser: {{url}}",
        },
        {
          p: "Travou em algum ponto? Responda a este e-mail e eu mesmo ajudo você. E se o Eccos não era o que você procurava, isso também me ajuda a saber.",
        },
      ],
    },
    "funnel-not-connected": {
      subject: "Posso ajudar a conectar seu número?",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "Sou o Santi, criei o Eccos. Obrigado por dar uma chance a ele 😄" },
        {
          p: "Vi que você ainda não conectou seu número do WhatsApp. Isso é feito no navegador, de preferência em um computador: [abra Números]({{url}}) e siga os passos. O primeiro número você conecta sem cartão e só paga quando funcionar.",
          text: "Vi que você ainda não conectou seu número do WhatsApp. Isso é feito no navegador, de preferência em um computador: abra Números ({{url}}) e siga os passos. O primeiro número você conecta sem cartão e só paga quando funcionar.",
        },
        { p: "Se não era o que você procurava, também me ajuda saber. O que eu poderia fazer para facilitar o uso para você?" },
      ],
    },
    "funnel-activated": {
      subject: "Seu número de WhatsApp está funcionando",
      preheader: "Seu número está configurado e funcionando.",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "{{first_message}} Seu número **{{phone}}** está configurado e funcionando." },
        { p: "Você tem 72 horas para continuar a configuração, até **{{window_ends}}**." },
        {
          p: "Para mantê-lo funcionando depois, a assinatura custa 5 € por mês por este número, mais IVA. O Eccos nunca cobra por mensagem.",
        },
        { button: "Iniciar assinatura" },
        {
          p: "Se você não assinar, nada é apagado. O envio para e as mensagens novas não são reenviadas à sua ferramenta até você assinar.",
        },
        { p: "Qualquer dúvida, responda a este e-mail." },
      ],
    },
    "funnel-window-ending": {
      subject: "Faltam 24 horas para manter seu número funcionando",
      preheader: "Seu período de configuração termina amanhã.",
      blocks: [
        { p: "Olá {{name}}," },
        {
          p: "Seu período de configuração termina amanhã, **{{window_ends}}**. A partir de então, o Eccos para de enviar e de reenviar as mensagens novas à sua ferramenta.",
        },
        { p: "As mensagens novas continuam sendo salvas, você ainda pode lê-las no Eccos e seu número continua registrado na Meta." },
        { p: "Para manter tudo funcionando, a assinatura custa 5 € por mês, mais IVA." },
        { button: "Iniciar assinatura" },
        { p: "Se algo estiver impedindo você, responda e me conte." },
      ],
    },
    "funnel-paused": {
      subject: "Seu número está pausado. Nada foi perdido.",
      preheader: "As mensagens continuam salvas. Assine para retomar.",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "{{opening}}" },
        { list: "O que parou", items: ["O envio de mensagens pelo Eccos.", "O reenvio das mensagens novas à sua ferramenta."] },
        {
          list: "O que continua funcionando",
          items: ["Cada mensagem nova é salva.", "Você pode ler tudo no Eccos.", "Seu número continua registrado na Meta."],
        },
        { p: "Quando você assinar (5 € por mês, mais IVA), tudo volta a funcionar." },
        { button: "Iniciar assinatura" },
        { p: "Depois, você escolhe se quer enviar as mensagens salvas à sua ferramenta. O Eccos nunca as envia por conta própria." },
        { p: "Qualquer dúvida, responda a este e-mail." },
      ],
    },
    "funnel-activation-nudge": {
      subject: "Seu número está conectado. Vamos ver funcionando?",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "Seu número {{phone}} está conectado ao Eccos, mas nenhuma mensagem passou por ele ainda." },
        {
          p: "O teste mais rápido leva um minuto: [mande um WhatsApp para o seu número e responda pelo Eccos]({{url}}). Quando a resposta chegar, está funcionando.",
          text: "O teste mais rápido leva um minuto: mande um WhatsApp para o seu número e responda pelo Eccos. Quando a resposta chegar, está funcionando: {{url}}",
        },
        { p: "Travou em algum ponto? Responda a este e-mail e eu mesmo ajudo você." },
      ],
    },
    "funnel-alert": {
      subject: "Seu número de WhatsApp precisa de atenção",
      preheader: "Uma nota rápida sobre o seu número.",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "{{situation}}" },
        { p: "{{action}}" },
        { button: "Abrir o Eccos" },
        { p: "Travou em algum ponto? Responda a este e-mail e eu mesmo ajudo você." },
      ],
    },
    "funnel-cancelled": {
      subject: "Sentiu falta de algo no Eccos?",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "Vi que você cancelou a assinatura. Tudo continua funcionando até o fim do período que você já pagou." },
        { p: "Gostaria de entender um pouco melhor o motivo, para poder melhorar o Eccos. Você sentiu falta de alguma coisa ou achou algo complicado de usar?" },
        { p: "Qualquer detalhe me ajuda, mesmo que seja uma linha 😄" },
      ],
    },
    "funnel-never-activated": {
      subject: "Seu número será pausado em 2 dias. Posso ajudar?",
      preheader: "Normalmente falta um pequeno passo.",
      blocks: [
        { p: "Olá {{name}}," },
        {
          p: "Você conectou **{{phone}}** em {{connected_on}}, mas nenhuma mensagem passou pelo Eccos ainda. Normalmente falta um pequeno passo.",
        },
        { p: "Em **{{pauses_on}}** o número será pausado. Até lá você pode terminar a configuração. Leva poucos minutos." },
        { button: "Terminar a configuração" },
        { p: "Ou responda e me conte o que você queria fazer com ele. Eu indico o passo certo." },
      ],
    },
  },
};
