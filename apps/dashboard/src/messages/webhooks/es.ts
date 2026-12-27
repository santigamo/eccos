import type { ReactNode } from "react";
import { formatNumber, plural } from "../../i18n/format";
import type { WebhooksCopy } from "./en";


export const es: WebhooksCopy = {
  page: { title: "Webhooks", kicker: "Integración" },

  tag: { forwarding: "reenviando", paused: "en pausa", noTarget: "sin destino" },

  oneTarget: "Un destino para el espacio de trabajo · Todos los números reenvían aquí salvo los que tienen uno propio",

  facts: {
    label: "Reenvío de un vistazo",
    lastForward: "Último reenvío",
    newest: "fila de entrega más reciente",
    nothing: "aún no se ha reenviado nada",
    moment: { queued: "en cola", finished: "terminado" },
    attemptWord: (n: number) => plural("es", n, { one: "intento", other: "intentos" }),
    took: " · tardó ",
    attemptsKicker: "Intentos",
    attemptsCaption: "intentos de reenvío",
    attemptsAria: (n: number) => `${n} intentos de reenvío de entregas`,
    deliveries: "entregas",
    noDeliveries: "No hay entregas hasta que el número esté activo.",
    responseTime: "Tiempo de respuesta",
    typical: "respuesta típica (p50)",
    notTimed: "aún no se ha medido ninguna respuesta",
    p95: "p95",
    deliveryWord: (n: number) => plural("es", n, { one: "entrega", other: "entregas" }),
    signing: "Firma",
    secretSet: "secreto definido",
    noSecret: "sin secreto",
    signed: "todas las entregas van firmadas",
    unsigned: "las entregas salen sin firmar",
  },

  notices: {
    failedAttempts: (failures: number | null) =>
      failures === null || failures <= 0 ? "intentos fallidos repetidos" : `${plural("es", failures, { one: `${failures} intento fallido`, other: `${failures} intentos fallidos` })}`,
    waiting: (deadline: string) => `Los eventos en cola esperan; cada uno se borra ${deadline}.`,
    retentionDays: (days: number) => `${days} días después de llegar`,
    retentionEnds: "cuando termina su ventana de retención",
    paused: (until: ReactNode, failed: string, waiting: string): ReactNode[] => [
      "Reenvío en pausa hasta ",
      until,
      ` tras ${failed}. Después, una entrega pondrá a prueba tu servidor y el reenvío se reanuda si responde. ${waiting}`,
    ],
    testing: (failed: string, waiting: string) =>
      `Reenvío en pausa tras ${failed}. La pausa ha terminado: la siguiente entrega pondrá a prueba tu servidor y el reenvío se reanuda si responde. ${waiting}`,
    slow: (duration: string) =>
      `Tu servidor tarda ${duration} en responder sus entregas más lentas (p95), por encima de los 2 s que debería respetar. Responde 2xx en cuanto guardes el lote y procésalo después.`,
    guide: "Leer la guía de webhooks",
  },

  fromMeta: {
    title: "Desde Meta",
    description: "Dónde entrega Meta los eventos de esta cuenta. Eccos verifica cada evento con el secreto de la app antes de ponerlo en cola.",
    callbackUrl: "URL de recepción",
    connectedAt: "Conectada el",
  },

  reference: {
    title: "Referencia del reenvío",
    description: "Lo que Eccos envía a tu servidor y lo que hace cuando tu servidor no responde.",
    request: "Petición",
    body: "Cuerpo",
    firstEvent: "el tipo del primer evento",
    firstEventNote: "Un lote puede llevar varios; la cabecera nombra el primero.",
    signatureValue: "sha256=<HMAC-SHA256 en hex del cuerpo sin procesar>",
    signatureNote: "Solo se envía mientras hay un secreto de firma definido.",
    idempotencyValue: "la clave del lote, la misma en cada reintento",
    accepted: "Aceptado",
    acceptedValue: "cualquier 2xx",
    acceptedNote: "Cualquier otra respuesta se reintenta, y también si se agota el tiempo de espera.",
    answerTime: "Tiempo de respuesta",
    answerValue: "menos de 2 s",
    answerNote: "Responde 2xx en cuanto guardes el lote y procésalo después. Una respuesta lenta retiene los lotes que vienen detrás.",
    retries: "Reintentos",
    retriesValue: "6 intentos · de 5 s a 1 h, ×5 cada vez, ±10 % de variación",
    timeout: "Tiempo de espera",
    timeoutValue: "5 s por intento",
    pauses: "Pausas",
    pausesValue: "tras 5 fallos seguidos · de 30 s hasta 10 min",
    pausesNote:
      "Cuentan los tiempos de espera agotados, los errores de conexión, los 5xx y los 429. Los eventos esperan en la cola; el reenvío se reanuda cuando una entrega de prueba obtiene respuesta.",
    redirects: "Redirecciones",
    redirectsValue: "rechazadas",
    redirectsNote: "Un 3xx hace fallar el intento; apunta el destino a la URL final.",
  },

  target: {
    title: "Destino del reenvío",
    noTarget: "Sin destino de reenvío",
    noTargetBody: (retention: string) =>
      `La URL de tu servidor a la que Eccos envía cada mensaje y estado según llega. Solo la necesitas si tu propio sistema debe recibirlos; Conversaciones funciona sin ella. Mientras no pongas una, los eventos quedan retenidos: al guardar un destino se envía todo lo retenido, y cada evento se borra ${retention}.`,
    noTargetBodyRelay: (retention: string) =>
      `La URL de tu servidor a la que Eccos envía cada mensaje y estado según llega. Este espacio de trabajo no guarda el contenido de los mensajes, así que sin un destino no quedan en ningún otro sitio: los eventos quedan retenidos, al guardar un destino se envía todo lo retenido, y cada evento se borra ${retention}.`,
    url: "URL de reenvío",
    invalid: "Pega la dirección completa de tu servidor, como https://example.com/webhook. Debe ser pública y empezar por https://.",
    secret: "Secreto de firma",
    keepSecret: "déjalo en blanco para conservar el secreto guardado",
    noSecretSet: "sin secreto definido",
    generate: "Generar",
    hide: "Ocultar",
    show: "Mostrar",
    writeOnly: "Solo escritura · ¿Lo perdiste? Define uno nuevo aquí y en tu servidor — las entregas se reintentan mientras no coincidan",
    save: "Guardar",
    saving: "Guardando…",
    remove: "Quitar destino",
    removing: "Quitando…",
    cancel: "Cancelar",
    saved: "Guardado. Destino de reenvío actualizado.",
    removed: "Quitado. Los eventos esperan un destino.",
    overrideTitle: "Destino propio de este número",
    overrideBody: "Los eventos de esta cuenta de WhatsApp Business van aquí en vez de al destino del espacio de trabajo.",
    useWorkspace: "Usar el destino del espacio de trabajo",
    confirmUseWorkspace: "¿Quitar el destino propio de este número y su secreto? Sus eventos irán al destino del espacio de trabajo, y esperarán en la cola mientras no haya ninguno.",
    overrideRemoved: "Quitado. Este número reenvía al destino del espacio de trabajo.",
    confirmRemove:
      "¿Quitar el destino de reenvío del espacio de trabajo? Los números sin destino propio dejan de reenviar, y sus eventos esperan en la cola en vez de fallar contra un destino que ya no existe. El secreto de firma se conserva.",
  },

  besides: {
    heading: "Además de los mensajes, enviar",
    notices: {
      title: "Avisos de plantillas y números",
      detail: "Una plantilla rechazada, un número desconectado…",
      platform: "Siempre activos en una plataforma.",
    },
    history: {
      title: "Historial importado",
      detail: "Los chats antiguos que WhatsApp comparte al conectar un número de la app Business.",
      undelivered: (n) =>
        plural("es", n, { one: `${formatNumber("es", n)} mensaje de este número no llegó.`, other: `${formatNumber("es", n)} mensajes de este número no llegaron.` }),
      retry: "Volver a enviar",
    },
    readOnly: "Solo los propietarios y admins pueden cambiarlo.",
    failed: "Ahora mismo no se puede guardar el cambio. Inténtalo de nuevo.",
    guide: "Ver qué llega",
  },

  returnOrigin: {
    title: "Origen de retorno",
    body: "Adonde vuelven tus clientes tras conectar WhatsApp con una sesión de conexión. Un origen https, sin ruta: cada returnUrl que envíes debe estar en él.",
    notSet: "Sin origen de retorno · Las sesiones de conexión se rechazan hasta que pongas uno",
    label: "Origen",
    invalid: "Usa https://host o https://host:puerto, sin ruta.",
    save: "Guardar origen",
    saved: "Guardado. Las sesiones de conexión vuelven a este origen.",
    remove: "Quitar origen",
    confirmRemove: "¿Quitar el origen de retorno? Las nuevas sesiones de conexión se rechazan hasta que pongas uno, y los clientes de las sesiones ya abiertas se quedan en la página de Eccos.",
    removed: "Quitado. Las sesiones de conexión se rechazan hasta que pongas un origen.",
  },

  resubscribe: {
    description: "Vuelve a hacer la comprobación de suscripción al webhook de Meta para esta app. Úsalo tras cambiar la URL de recepción, o si Meta desactivó la suscripción.",
    action: "Volver a suscribir",
    running: "Suscribiendo de nuevo…",
    done: "Suscrito de nuevo. Meta aceptó la suscripción al webhook.",
  },
};
