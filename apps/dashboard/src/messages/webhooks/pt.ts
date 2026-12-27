import type { ReactNode } from "react";
import { formatNumber, plural } from "../../i18n/format";
import type { WebhooksCopy } from "./en";


export const pt: WebhooksCopy = {
  page: { title: "Webhooks", kicker: "Integração" },

  tag: { forwarding: "reenviando", paused: "pausado", noTarget: "sem destino" },

  oneTarget: "Um destino para o espaço de trabalho · Todos os números reenviam para cá, exceto os que têm um próprio",

  facts: {
    label: "Reenvio em resumo",
    lastForward: "Último reenvio",
    newest: "linha de entrega mais recente",
    nothing: "nada reenviado ainda",
    moment: { queued: "na fila", finished: "concluído" },
    attemptWord: (n: number) => plural("pt", n, { one: "tentativa", other: "tentativas" }),
    took: " · levou ",
    attemptsKicker: "Tentativas",
    attemptsCaption: "tentativas de reenvio",
    attemptsAria: (n: number) => `${n} tentativas de reenvio de entregas`,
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
      "Reenvio pausado até ",
      until,
      ` após ${failed}. Depois, uma entrega testa o seu servidor e o reenvio volta se ele responder. ${waiting}`,
    ],
    testing: (failed: string, waiting: string) =>
      `Reenvio pausado após ${failed}. A pausa terminou: a próxima entrega testa o seu servidor e o reenvio volta se ele responder. ${waiting}`,
    slow: (duration: string) =>
      `O seu servidor leva ${duration} para responder às entregas mais lentas (p95), acima dos 2 s que ele deveria respeitar. Responda 2xx assim que o lote for salvo e processe-o depois.`,
    guide: "Ler o guia de webhooks",
  },

  fromMeta: {
    title: "Da Meta",
    description: "Onde a Meta entrega os eventos desta conta. O Eccos verifica cada evento com o segredo do app antes de colocá-lo na fila.",
    callbackUrl: "URL de recebimento",
    connectedAt: "Conectada em",
  },

  reference: {
    title: "Referência do reenvio",
    description: "O que o Eccos envia ao seu servidor e o que faz quando o servidor não responde.",
    request: "Requisição",
    body: "Corpo",
    firstEvent: "o tipo do primeiro evento",
    firstEventNote: "Um lote pode ter vários; o cabeçalho nomeia o primeiro.",
    signatureValue: "sha256=<HMAC-SHA256 em hex do corpo bruto>",
    signatureNote: "Enviada somente enquanto houver um segredo de assinatura definido.",
    idempotencyValue: "a chave do lote, a mesma em cada tentativa",
    accepted: "Aceito",
    acceptedValue: "qualquer 2xx",
    acceptedNote: "Qualquer outra resposta é tentada de novo, e também quando o tempo de espera se esgota.",
    answerTime: "Tempo de resposta",
    answerValue: "menos de 2 s",
    answerNote: "Responda 2xx assim que o lote for salvo e processe-o depois. Uma resposta lenta segura os lotes que vêm atrás.",
    retries: "Novas tentativas",
    retriesValue: "6 tentativas · de 5 s a 1 h, ×5 a cada vez, ±10% de variação",
    timeout: "Tempo limite",
    timeoutValue: "5 s por tentativa",
    pauses: "Pausas",
    pausesValue: "após 5 falhas seguidas · de 30 s até 10 min",
    pausesNote:
      "Contam os tempos limite esgotados, erros de conexão, 5xx e 429. Os eventos esperam na fila; o reenvio volta quando uma entrega de teste recebe resposta.",
    redirects: "Redirecionamentos",
    redirectsValue: "recusados",
    redirectsNote: "Um 3xx faz a tentativa falhar; aponte o destino para a URL final.",
  },

  target: {
    title: "Destino do reenvio",
    noTarget: "Sem destino de reenvio",
    noTargetBody: (retention: string) =>
      `A URL no seu servidor para a qual o Eccos envia cada mensagem e status assim que chega. Você só precisa de uma se o seu próprio sistema deve recebê-los; Conversas funciona sem ela. Enquanto você não definir uma, os eventos ficam retidos: ao salvar um destino, tudo o que está retido é enviado, e cada evento é apagado ${retention}.`,
    noTargetBodyRelay: (retention: string) =>
      `A URL no seu servidor para a qual o Eccos envia cada mensagem e status assim que chega. Este espaço de trabalho não guarda o conteúdo das mensagens, então sem um destino elas não ficam em nenhum outro lugar: os eventos ficam retidos, ao salvar um destino tudo o que está retido é enviado, e cada evento é apagado ${retention}.`,
    url: "URL de reenvio",
    invalid: "Cole o endereço completo do seu servidor, como https://example.com/webhook. Ele deve ser público e começar com https://.",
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
    saved: "Salvo. Destino de reenvio atualizado.",
    removed: "Removido. Os eventos esperam por um destino.",
    overrideTitle: "Destino próprio deste número",
    overrideBody: "Os eventos desta conta do WhatsApp Business vão para cá em vez do destino do espaço de trabalho.",
    useWorkspace: "Usar o destino do espaço de trabalho",
    confirmUseWorkspace: "Remover o destino próprio deste número e o segredo dele? Os eventos dele vão para o destino do espaço de trabalho, e esperam na fila enquanto não houver um.",
    overrideRemoved: "Removido. Este número reenvia para o destino do espaço de trabalho.",
    confirmRemove:
      "Remover o destino de reenvio do espaço de trabalho? Os números sem destino próprio deixam de reenviar, e os eventos deles esperam na fila em vez de falhar contra um destino que não existe mais. O segredo de assinatura é mantido.",
  },

  besides: {
    heading: "Além das mensagens, enviar",
    notices: {
      title: "Avisos de modelos e números",
      detail: "Um modelo recusado, um número desconectado…",
      platform: "Sempre ativos em uma plataforma.",
    },
    history: {
      title: "Histórico importado",
      detail: "As conversas antigas que o WhatsApp compartilha ao conectar um número do app Business.",
      undelivered: (n) =>
        plural("pt", n, { one: `${formatNumber("pt", n)} mensagem deste número não chegou.`, other: `${formatNumber("pt", n)} mensagens deste número não chegaram.` }),
      retry: "Enviar de novo",
    },
    readOnly: "Só proprietários e admins podem mudar isso.",
    failed: "Não foi possível salvar a mudança agora. Tente de novo.",
    guide: "Ver o que chega",
  },

  returnOrigin: {
    title: "Origem de retorno",
    body: "Para onde seus clientes voltam depois de conectar o WhatsApp com uma sessão de conexão. Uma origem https, sem caminho: todo returnUrl que você enviar precisa estar nela.",
    notSet: "Sem origem de retorno · As sessões de conexão são recusadas até você definir uma",
    label: "Origem",
    invalid: "Use https://host ou https://host:porta, sem caminho.",
    save: "Salvar origem",
    saved: "Salvo. As sessões de conexão voltam para esta origem.",
    remove: "Remover origem",
    confirmRemove: "Remover a origem de retorno? Novas sessões de conexão são recusadas até você definir uma, e os clientes das sessões já abertas ficam na página do Eccos.",
    removed: "Removida. As sessões de conexão são recusadas até você definir uma origem.",
  },

  resubscribe: {
    description: "Refaz a verificação de inscrição no webhook da Meta para este app. Use depois de mudar a URL de recebimento ou se a Meta desativou a inscrição.",
    action: "Inscrever de novo",
    running: "Inscrevendo de novo…",
    done: "Inscrito de novo. A Meta aceitou a inscrição no webhook.",
  },
};
