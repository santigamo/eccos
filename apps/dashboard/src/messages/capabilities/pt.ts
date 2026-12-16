import type { CapabilityCopy } from "./en";

export const pt: CapabilityCopy = {
  tags: {
    ready: "ativo",
    pending: "pendente",
    failed: "falhou",
    disconnected: "desconectado",
    send_unverified: "envio não verificado",
    send_blocked: "envio bloqueado",
  },
  suspect: "A Meta recusou o histórico (#10). Teste o envio antes de confiar.",
  blockLine: {
    credit_line: "A linha de crédito de outro provedor segue vinculada na Meta.",
    payment: "A Meta encontrou um problema na forma de pagamento desta conta.",
    restricted: "A Meta restringiu esta conta do WhatsApp.",
  },
  fix: {
    payment: {
      title: "A Meta não consegue cobrar esta conta",
      steps: [
        "Configurações do negócio → Cobrança e pagamentos → Contas → sua conta do WhatsApp",
        "Formas de pagamento → adicione um cartão válido, ou corrija o que falhou",
      ],
      link: "Abrir cobrança da Meta",
    },
    restricted: {
      title: "A Meta restringiu este número",
      steps: ["Gerenciador do WhatsApp → Qualidade da conta", "Leia a restrição e peça uma análise se ela estiver errada"],
      link: "Abrir Gerenciador do WhatsApp",
    },
    credit_line: {
      title: "A Meta ainda bloqueia este número",
      steps: [
        "Configurações do negócio → Cobrança e pagamentos → Contas → sua conta do WhatsApp",
        "Formas de pagamento → Definir como padrão no seu cartão",
        "Se a linha do provedor antigo não aparecer como removida, peça que ele a revogue",
      ],
      link: "Abrir cobrança da Meta",
    },
  },
  owner: (name: string | null, id: string) =>
    `Corrija a cobrança no portfólio ${name ? `${name} (ID ${id})` : `com ID ${id}`}, o dono desta conta do WhatsApp.`,
  marks: {
    receive: "Receber",
    send: "Enviar",
    history: {
      imported: "Histórico",
      partial: "Histórico importado em parte",
      pending: "Histórico",
      not_imported: "Histórico não importado",
      not_applicable: "Sem histórico para importar",
    },
    words: { yes: "verificado", open: "ainda não verificado", no: "bloqueado" },
  },
  bulkRefusal: {
    send_not_verified: "Teste o envio primeiro: este número ainda não entregou nenhuma mensagem.",
    send_blocked: "A Meta está recusando envios deste número. Resolva em Números.",
  },
  bulkBanner: {
    blockedTitle: "A Meta está recusando envios deste número",
    howToFix: "Como resolver",
    broadcastTitle: "Teste o envio antes da primeira transmissão",
    scheduledTitle: "Teste o envio antes de agendar",
    line: "Respostas avulsas pela caixa de entrada e pela API continuam funcionando.",
    testSending: "Testar envio",
  },
  held: {
    send_not_verified: "Sai quando o envio for verificado, ou expira.",
    send_blocked: "Sai quando a Meta deixar este número enviar, ou expira.",
  },
  stalled: {
    arrival: "Ainda não chegou nenhuma mensagem com o código.",
    delivery: "A Meta ainda não confirmou a entrega.",
  },
};
