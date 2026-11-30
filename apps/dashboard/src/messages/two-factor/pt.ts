import type { TwoFactorCopy } from "./en";

export const pt: TwoFactorCopy = {
  code: {
    appHint: "Digite o código de 6 dígitos do seu app autenticador.",
    backupHint: "Digite um dos códigos de backup que você salvou ao configurar a verificação em duas etapas. Cada um vale uma única vez.",
    codeLabel: "Código",
    backupLabel: "Código de backup",
    verify: "Verificar",
    verifying: "Verificando…",
    turnOn: "Ativar",
    useApp: "Usar o app autenticador",
    useBackup: "Usar um código de backup",
  },

  errors: {
    unavailable: "Não foi possível verificar o código agora. Tente de novo.",
    locked: (minutes?: number) =>
      `Códigos errados demais. Aguarde ${minutes === undefined ? "alguns minutos" : minutes === 1 ? "1 minuto" : `${minutes} minutos`} e tente de novo.`,
    wrongPassword: "Essa senha não está correta.",
    expired: "Este login expirou. Comece de novo com sua senha.",
    wrongCode: "Esse código não confere. Verifique e tente de novo.",
    signedOut: "Esta sessão não está mais ativa. Recarregue a página e entre de novo.",
    used: "Esse código já foi usado. Aguarde seu app autenticador mostrar um novo.",
    notEnrolled: "A verificação em duas etapas ainda não está configurada nesta conta. Conclua em Configurações.",
    emailCodeJustSent: "Um código foi enviado há menos de um minuto. Confira seu e-mail ou aguarde e tente de novo.",
    emailCodeWrong: "Esse código não está correto ou expirou. Envie um novo.",
    sendFailed: "Não foi possível enviar o código agora. Tente de novo.",
    startFailed: "Não foi possível iniciar a configuração agora. Seu código continua válido: tente de novo.",
  },

  signIn: { title: "Código de verificação", startAgain: "Começar de novo" },

  panel: {
    title: "Verificação em duas etapas",
    description: "Um código de um app autenticador ao entrar. É necessária para conectar números e para gerenciar chaves de API, membros e configurações de webhook.",
    on: "Ativada",
    onNote: "Os logins nesta conta pedem um código do seu app autenticador.",
  },

  setup: {
    password: "Sua senha",
    emailCode: "Código do seu e-mail",
    emailHint: "Enviamos um código para o seu e-mail. Ele vale uma única vez, por 10 minutos.",
    emailMe: "Enviar um código por e-mail",
    sending: "Enviando…",
    continue: "Continuar",
    starting: "Iniciando…",
    sendNew: "Enviar um novo código",
    qr: "Código QR para o seu app autenticador",
    scan: "Escaneie o código com um app autenticador ou digite esta chave manualmente.",
  },

  backup: {
    title: "Códigos de backup",
    sheetTitle: "Salve seus códigos de backup",
    sheetDescription: "A verificação em duas etapas está ativada. O que você estava fazendo continua assim que você os salvar.",
    note: "A verificação em duas etapas está ativada. Salve-os agora: cada código permite um login se você perder seu app autenticador, e você não os verá de novo.",
    copy: "Copiar",
    copied: "Copiado",
    done: "Concluído",
    copyFailed: "O navegador recusou a cópia. Selecione os códigos acima e copie-os manualmente.",
  },

  stepUp: {
    "totp-required": {
      title: "Configure a verificação em duas etapas",
      prompt: "A ação que você iniciou precisa dela. Configure aqui e a ação continua; a página ao fundo fica como estava.",
    },
    "reauth-required": {
      title: "Confirme que é você",
      prompt:
        "A ação que você iniciou precisa do seu código de verificação de novo. Ela continua assim que você confirmar; a página ao fundo fica como estava.",
    },
  },
};
