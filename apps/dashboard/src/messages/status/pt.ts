import { plural } from "../../i18n/format";
import type { StatusCopy } from "./en";

export const pt: StatusCopy = {
  words: {
    healthy: "saudável",
    degraded: "degradado",
    unhealthy: "com falhas",
    active: "ativo",
    delivered: "entregue",
    sent: "enviado",
    read: "lido",
    completed: "concluído",
    approved: "aprovado",
    forwarding: "reenviando",
    paused: "pausado",
    forwarded: "reenviado",
    held: "retido",
    queued: "na fila",
    retrying: "tentando de novo",
    pending: "pendente",
    "no target": "sem destino",
    unreachable: "inacessível",
    failed: "com falha",
    disconnected: "desconectado",
    rejected: "rejeitado",
    "not created": "não criado",
    halted: "interrompido",
    unknown: "desconhecido",
    "invalid number": "número inválido",
    "missing value": "valor ausente",
    "too long": "longo demais",
    not_coexistence: "sem coexistência",
    undelivered: "não entregue",
  },

  counts: {
    empty: { messages: "Nenhuma mensagem registrada ainda.", deliveries: "Nenhum reenvio registrado ainda." },
    by: { messages: "mensagens por status", deliveries: "reenvios por status" },
  },

  page: {
    title: "Status",
    kicker: "Gateway",
    gatewayStatus: "Status do gateway: ",
    traffic: "O tráfego em resumo",
    events: {
      kicker: "Eventos",
      caption: "eventos recebidos",
      aria: (count: number) => `${count} eventos recebidos`,
      fromPeople: (count: number) => plural("pt", count, { zero: "nenhum de pessoas", one: `${count} de uma pessoa`, other: `${count} de pessoas` }),
    },
    messages: { kicker: "Mensagens", caption: "mensagens enviadas", aria: (count: number) => `${count} mensagens enviadas` },
    undelivered: {
      kicker: "Não entregues · 24 h",
      caption: (sends: number) => plural("pt", sends, { zero: "nenhum envio", one: "de 1 envio", other: `de ${sends} envios` }),
      aria: (count: number, sends: number) =>
        `Não entregues nas últimas 24 horas: ${count} de ${sends} ${plural("pt", sends, { zero: "envios", one: "envio", other: "envios" })}`,
      otherReason: "Outro motivo",
      noNumber: "sem número",
      byReason: "Não entregues, por motivo",
      byNumber: "Não entregues, por número",
      ratio: (count: number, sends: number) => `${count} de ${sends}`,
    },
    forwards: { kicker: "Reenvios", caption: "lotes para o seu servidor", aria: (count: number) => `${count} lotes de reenvio` },
    connection: {
      title: "Conexão",
      wabaId: "WABA ID",
      phoneNumberId: "ID do número de telefone",
      displayPhone: "Telefone exibido",
      connectedAt: "Conectado em",
    },
    scope: {
      title: "Escopo",
      mode: "Modo",
      accountScoped: "Por conta",
      account: "Conta",
      accountId: "ID da conta",
      selectedWaba: "WABA selecionada",
      registered: "WABAs e telefones registrados",
      selected: "selecionada",
      notLabelled: "sem rótulo",
    },
  },

  health: {
    generic: {
      degraded: "O gateway está funcionando com capacidade reduzida.",
      unhealthy: "O reenvio para o seu servidor está falhando.",
    },
    readiness: {
      send_blocked: "A Meta está recusando os envios deste número.",
      disconnected: "Este número está desconectado do Eccos.",
    },
    circuitOpen: "O reenvio para o seu servidor está falhando; nova tentativa automática.",
    checkWebhooks: "Conferir webhooks",
    batchFailed: (time: string) => `O lote de reenvio das ${time} falhou depois de todas as tentativas. Confira o seu servidor e tente de novo.`,
    openQueue: "Abrir a fila de reenvio",
    forwardingDelayed: "O reenvio para o seu servidor está atrasado e tentando de novo.",
    sendsFailing: (count: number) =>
      plural("pt", count, {
        one: `${count} mensagem não chegou à Meta na última hora.`,
        other: `${count} mensagens não chegaram à Meta na última hora.`,
      }),
    openFailedMessages: "Abrir as mensagens com falha",
    retryable: (count: number) =>
      plural("pt", count, {
        one: `O reenvio está funcionando; ainda dá para tentar de novo ${count} lote anterior.`,
        other: `O reenvio está funcionando; ainda dá para tentar de novo ${count} lotes anteriores.`,
      }),
    setTarget: "Definir um destino de reenvio",
    openNumbers: "Abrir números",
  },

  held: {
    count: (pending: number) =>
      plural("pt", pending, {
        one: `${pending} evento aguarda um destino de reenvio.`,
        other: `${pending} eventos aguardam um destino de reenvio.`,
      }),
    sentence: (pending: number, retentionDays: number | null | undefined) => {
      const deadline = retentionDays ? `${retentionDays} dias depois de chegar` : "quando terminar o prazo de retenção";
      return plural("pt", pending, {
        one: `${pending} evento aguarda um destino de reenvio. Salve um e ele é enviado na hora. Ele é apagado ${deadline}.`,
        other: `${pending} eventos aguardam um destino de reenvio. Salve um e eles são enviados na hora. Cada um é apagado ${deadline}.`,
      });
    },
    setTarget: "Definir um destino de reenvio",
  },
};
