import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";
import { INVITATION_LIFETIME_DAYS } from "../../lib/invitation-expiry";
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
      },
    },
  },

  templates: {
    "verify-email": {
      subject: "Verifique seu e-mail no Eccos",
      preheader: "Confirme seu endereço para concluir a criação da conta.",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "Confirme seu endereço de e-mail para concluir a criação da sua conta no Eccos." },
        { button: "Verificar e-mail" },
        { p: `O link vale por ${AUTH_LINK_EXPIRY.pt}. Se você não criou uma conta, pode ignorar este e-mail.` },
      ],
    },
    "reset-password": {
      subject: "Redefina sua senha do Eccos",
      preheader: "Use este link para escolher uma nova senha.",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "Recebemos um pedido para redefinir a senha da sua conta no Eccos." },
        { button: "Redefinir senha" },
        { p: `O link vale por ${AUTH_LINK_EXPIRY.pt}. Se não foi você, ignore este e-mail: sua senha continua a mesma.` },
      ],
    },
    "invite-member": {
      subject: "{{inviter_name}} convidou você para {{workspace}} no Eccos",
      preheader: "Aceite o convite para entrar no espaço de trabalho.",
      blocks: [
        { p: "Olá," },
        { p: "{{inviter_name}} ({{inviter_email}}) convidou você para entrar em **{{workspace}}** no Eccos." },
        { button: "Aceitar convite" },
        { p: `Entre, ou crie uma conta com este endereço de e-mail, para aceitar. O convite vale por ${INVITATION_LIFETIME_DAYS} dias.` },
      ],
    },
    "two-factor-code": {
      subject: "Seu código de verificação do Eccos",
      preheader: "Use este código para ativar a verificação em duas etapas.",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "Use este código para configurar a verificação em duas etapas na sua conta do Eccos:" },
        { code: "{{code}}" },
        { p: "Funciona uma única vez e expira em 10 minutos. Se não foi você que pediu, ignore este e-mail." },
      ],
    },
    "two-factor-changed": {
      subject: "A verificação em duas etapas da sua conta do Eccos mudou",
      preheader: "Foi feita uma alteração no seu segundo fator.",
      blocks: [
        { p: "Olá {{name}}," },
        { p: "{{change}}" },
        { p: "Se foi você, não há mais nada a fazer. Se não foi, redefina sua senha agora e responda a este e-mail." },
      ],
    },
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
