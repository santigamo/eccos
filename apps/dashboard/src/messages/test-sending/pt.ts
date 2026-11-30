import type { TestSendingCopy } from "./en";

export const pt: TestSendingCopy = {
  title: "Testar envio",
  description: "Uma mensagem de outro celular, uma resposta do Eccos.",
  inConversations: { before: "Já tem clientes escrevendo? Responda a um em", link: "Conversas", after: "e pronto." },
  write: {
    send: "De outro celular, envie",
    to: "para",
    note: "Use um celular pessoal, não o que tem o app Business.",
    receivedFrom: (number: string) => `Recebida de ${number}`,
    copyMessage: "Copiar mensagem",
    copyNumber: "Copiar número",
    qrLabel: (number: string) => `Código QR que abre o WhatsApp com a mensagem para ${number}`,
    scan: "Ou escaneie este QR: o WhatsApp abre com a mensagem digitada.",
    waiting: "Aguardando sua mensagem.",
  },
  reply: {
    text: "Envie a resposta pelo Eccos",
    note: "Ela também aparece no app Business. É normal.",
    action: "Enviar resposta",
    failed: "Não conseguimos enviar a resposta. Tente de novo em instantes.",
  },
  delivered: {
    text: "A Meta entrega",
    note: "Esperamos que seja entregue, não só enviado.",
    waiting: "Aguardando a confirmação de entrega da Meta.",
    refused: (reason: string | null) => `A Meta não entregou a resposta${reason ? `: ${reason}` : ""}.`,
  },
  onePhone: "Só tem um celular? Pule esta etapa: sua primeira mensagem entregue verifica o número.",
  tryAgain: "Tentar de novo",
  verified: {
    kicker: "Envio verificado",
    title: "Seu número pode enviar e receber",
    line: "A Meta entregou a resposta, então este número pode enviar em massa.",
    broadcast: "Criar uma transmissão",
    done: "Concluído",
  },
  blocked: {
    kicker: "Envio bloqueado",
    metaError: (code: string) => `Erro da Meta ${code}`,
    fixInMeta: "Resolva na Meta",
    retest: "Já resolvi, testar de novo",
    guide: "Guia",
  },
};
