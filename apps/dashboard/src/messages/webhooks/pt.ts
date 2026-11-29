import type { ReactNode } from "react";
import { plural } from "../../i18n/format";
import type { WebhooksCopy } from "./en";


export const pt: WebhooksCopy = {
  page: { title: "Webhooks", kicker: "Integração" },

  tag: { forwarding: "encaminhando", paused: "pausado", noTarget: "sem destino" },

  oneTarget: "Um destino por conta do WhatsApp Business · Todos os números dela encaminham para cá",

  facts: {
    label: "Encaminhamento em resumo",
    lastForward: "Último encaminhamento",
    newest: "linha de entrega mais recente",
    nothing: "nada encaminhado ainda",
    moment: { queued: "na fila", finished: "concluído" },
    attemptWord: (n: number) => plural("pt", n, { one: "tentativa", other: "tentativas" }),
    took: " · levou ",
    attemptsKicker: "Tentativas",
    attemptsCaption: "tentativas de encaminhamento",
    attemptsAria: (n: number) => `${n} tentativas de encaminhamento de entregas`,
    deliveries: "entregas",
    noDeliveries: "Não há entregas até o número estar ativo.",
    responseTime: "Tempo de resposta",
    typical: "resposta típica (p50)",
    notTimed: "nenhuma resposta medida ainda",
    p95: "p95",
    deliveryWord: (n: number) => plural("pt", n, { one: "entrega", other: "entregas" }),
    signing: "Assinatura",
    secretSet: "segredo definido",
    noSecret: "sem segredo",
    signed: "toda entrega é assinada",
    unsigned: "as entregas saem sem assinatura",
  },

  notices: {
    failedAttempts: (failures: number | null) =>
      failures === null || failures <= 0 ? "tentativas falhas repetidas" : `${plural("pt", failures, { one: `${failures} tentativa falha`, other: `${failures} tentativas falhas` })}`,
    waiting: (deadline: string) => `Os eventos na fila esperam; cada um é apagado ${deadline}.`,
    retentionDays: (days: number) => `${days} dias depois de chegar`,
    retentionEnds: "quando a janela de retenção dele termina",
    paused: (until: ReactNode, failed: string, waiting: string): ReactNode[] => [
      "Encaminhamento pausado até ",
      until,
      ` após ${failed}. Depois, uma entrega testa o seu servidor e o encaminhamento volta se ele responder. ${waiting}`,
    ],
    testing: (failed: string, waiting: string) =>
      `Encaminhamento pausado após ${failed}. A pausa terminou: a próxima entrega testa o seu servidor e o encaminhamento volta se ele responder. ${waiting}`,
    slow: (duration: string) =>
      `O seu servidor leva ${duration} para responder às entregas mais lentas (p95), acima dos 2 s que ele deveria respeitar. Responda 2xx assim que o lote for salvo e processe-o depois.`,
    guide: "Ler o guia de webhooks",
  },

  fromMeta: {
    title: "Da Meta",
    description: "Onde a Meta entrega os eventos desta conta. O Eccos verifica cada callback com o segredo do app antes de colocá-lo na fila.",
    callbackUrl: "URL de callback",
    connectedAt: "Conectada em",
  },

  reference: {
    title: "Referência do encaminhamento",
    description: "O que o Eccos envia ao seu servidor e o que faz quando o servidor não responde.",
    request: "Requisição",
    body: "Corpo",
    firstEvent: "o tipo do primeiro evento",
    firstEventNote: "Um lote pode ter vários; o cabeçalho nomeia o primeiro.",
    signatureValue: "sha256=<HMAC-SHA256 em hex do corpo bruto>",
    signatureNote: "Enviada somente enquanto houver um segredo de assinatura definido.",
    idempotencyValue: "SHA-256 em hex do corpo bruto",
    accepted: "Aceito",
    acceptedValue: "qualquer 2xx",
    acceptedNote: "Qualquer outra resposta é tentada de novo, e um timeout também.",
    answerTime: "Tempo de resposta",
    answerValue: "menos de 2 s",
    answerNote: "Responda 2xx assim que o lote for salvo e processe-o depois. Uma resposta lenta segura os lotes que vêm atrás.",
    retries: "Novas tentativas",
    retriesValue: "6 tentativas · de 5 s a 1 h, ×5 a cada vez, ±10% de jitter",
    timeout: "Timeout",
    timeoutValue: "5 s por tentativa",
    pauses: "Pausas",
    pausesValue: "após 5 falhas seguidas · de 30 s até 10 min",
    pausesNote:
      "Contam timeouts, erros de conexão, 5xx e 429. Os eventos esperam na fila; o encaminhamento volta quando uma entrega de teste recebe resposta.",
    redirects: "Redirecionamentos",
    redirectsValue: "recusados",
    redirectsNote: "Um 3xx faz a tentativa falhar; aponte o destino para a URL final.",
  },

  target: {
    title: "Destino do encaminhamento",
    noTarget: "Sem destino de encaminhamento",
    noTargetBody: (retention: string) =>
      `A URL no seu servidor para a qual o Eccos envia cada mensagem e status assim que chega. Você só precisa de uma se o seu próprio sistema deve recebê-los; Conversas funciona sem ela. Enquanto você não definir uma, os eventos ficam retidos: ao salvar um destino, tudo o que está retido é enviado, e cada evento é apagado ${retention}.`,
    url: "URL de encaminhamento",
    secret: "Segredo de assinatura",
    keepSecret: "deixe em branco para manter o segredo salvo",
    noSecretSet: "nenhum segredo definido",
    generate: "Gerar",
    hide: "Ocultar",
    show: "Mostrar",
    writeOnly: "Somente escrita · Perdeu? Defina um novo aqui e no seu servidor — as entregas são tentadas de novo enquanto os dois divergirem",
    save: "Salvar",
    saving: "Salvando…",
    remove: "Remover destino",
    removing: "Removendo…",
    cancel: "Cancelar",
    saved: "Salvo. Destino de encaminhamento atualizado.",
    removed: "Removido. Os eventos esperam por um destino.",
    confirmRemove:
      "Remover o destino de encaminhamento? Depois disso nada é encaminhado, e os eventos esperam na fila em vez de falhar contra um destino que não existe mais. O segredo de assinatura é mantido.",
  },

  resubscribe: {
    description: "Executa de novo o handshake de inscrição no webhook da Meta para este app. Use depois de mudar a URL de callback ou se a Meta desativou a inscrição.",
    action: "Inscrever de novo",
    running: "Inscrevendo de novo…",
    done: "Inscrito de novo. A Meta aceitou a inscrição no webhook.",
  },
};
