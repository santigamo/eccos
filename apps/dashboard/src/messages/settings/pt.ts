import { plural } from "../../i18n/format";
import type { SettingsCopy } from "./en";

export const pt: SettingsCopy = {
  page: { title: "Configurações", kicker: "Configuração" },

  adminOnly: {
    title: "Gerenciado por um proprietário ou admin",
    detail: (billing: boolean) =>
      `Um proprietário ou admin deste espaço de trabalho gerencia ${billing ? "a cobrança e o histórico de conversas" : "o histórico de conversas"}.`,
  },

  workspace: {
    title: "Espaço de trabalho",
    description: "Seus números, chaves e registros pertencem a este espaço de trabalho. O suporte vai pedir o ID da conta dele.",
    name: "Nome",
    rename: "Renomear",
    save: "Salvar",
    saving: "Salvando…",
    cancel: "Cancelar",
    accountId: "ID da conta",
    yourRole: "Sua função",
    renameRetry: "Não foi possível renomear o espaço de trabalho agora. Tente de novo.",
    copy: { copy: "Copiar", copied: "Copiado", failed: "Falha ao copiar" },
  },

  retention: {
    title: "Histórico de conversas",
    description:
      "Por quanto tempo o Eccos guarda conversas e contatos. O buffer curto usado no encaminhamento é separado e não é afetado.",
    label: "Guardar conversas",
    forever: "Guardar para sempre",
    afterDays: (days: number) => `Apagar após ${plural("pt", days, { one: `${days} dia`, other: `${days} dias` })}`,
    olderDeleted: "As conversas e os contatos mais antigos são apagados em todos os números deste espaço de trabalho.",
    save: "Salvar",
    saving: "Salvando…",
  },

  twoFactor: {
    title: "Autenticação de dois fatores",
    description:
      "Um código de um app autenticador ao entrar. Conectar números, chaves de API, membros e configurações de webhook exigem isso.",
    on: "Ativada",
    onBody: "Os acessos a esta conta pedem um código do seu app autenticador.",
    emailCode: "Código do seu e-mail",
    emailHint: "Enviamos um código para o seu endereço de e-mail. Ele vale uma vez, por 10 minutos.",
    password: "Sua senha",
    continue: "Continuar",
    starting: "Iniciando…",
    emailMe: "Enviar um código por e-mail",
    sending: "Enviando…",
    sendNew: "Enviar um novo código",
    invalidPassword: "Essa senha não está correta.",
    codeJustSent: "Um código foi enviado há menos de um minuto. Confira seu e-mail ou espere e tente de novo.",
    codeRequired: "Esse código não está correto ou expirou. Envie um novo.",
    couldNotSend: "Não foi possível enviar o código agora. Tente de novo.",
    couldNotStart: "Não foi possível iniciar a configuração agora. Seu código ainda vale: tente de novo.",
    qr: "Código QR para o seu app autenticador",
    scan: "Leia o código com um app autenticador ou digite esta chave à mão.",
    backupTitle: "Códigos de backup",
    backupWarning:
      "A autenticação de dois fatores está ativada. Salve-os agora: cada código permite entrar uma vez se você perder o app autenticador, e você não vai vê-los de novo.",
    copy: "Copiar",
    copied: "Copiado",
    done: "Concluir",
    copyFailed: "O navegador recusou a cópia. Selecione os códigos acima e copie à mão.",
    saveCodes: "Salve seus códigos de backup",
    saveCodesBody: "A autenticação de dois fatores está ativada. O que você estava fazendo continua assim que você salvar.",
  },

  stepUp: {
    "totp-required": {
      title: "Configure a autenticação de dois fatores",
      prompt:
        "A ação que você iniciou precisa dela. Configure aqui e a ação continua; a página por trás fica como você deixou.",
    },
    "reauth-required": {
      title: "Confirme que é você",
      prompt:
        "A ação que você iniciou pede seu código de dois fatores de novo. Ela continua quando você confirmar; a página por trás fica como você deixou.",
    },
    unavailable: "Não foi possível verificar o código agora. Tente de novo.",
    locked: (minutes?: number) =>
      `Muitos códigos errados. Espere ${minutes === undefined ? "alguns minutos" : plural("pt", minutes, { one: `${minutes} minuto`, other: `${minutes} minutos` })} e tente de novo.`,
    signedOut: "Esta sessão não está mais ativa. Recarregue a página e entre de novo.",
    used: "Esse código já foi usado. Espere o seu app autenticador mostrar um novo.",
    notEnrolled: "A autenticação de dois fatores ainda não está configurada nesta conta. Conclua em Configurações.",
    invalidCode: "Esse código não confere. Verifique e tente de novo.",
  },
};
