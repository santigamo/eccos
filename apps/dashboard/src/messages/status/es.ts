import { plural } from "../../i18n/format";
import type { StatusCopy } from "./en";

export const es: StatusCopy = {
  words: {
    healthy: "correcto",
    degraded: "degradado",
    unhealthy: "con fallos",
    active: "activo",
    delivered: "entregado",
    sent: "enviado",
    read: "leído",
    completed: "completado",
    approved: "aprobada",
    forwarding: "reenviando",
    paused: "en pausa",
    forwarded: "reenviado",
    held: "retenido",
    queued: "en cola",
    retrying: "reintentando",
    pending: "pendiente",
    "no target": "sin destino",
    unreachable: "inaccesible",
    failed: "fallido",
    disconnected: "desconectado",
    rejected: "rechazada",
    "not created": "no creada",
    halted: "detenida",
    unknown: "desconocido",
    "invalid number": "número no válido",
    "missing value": "falta un valor",
    "too long": "demasiado largo",
    not_coexistence: "sin coexistencia",
    undelivered: "no entregado",
  },

  counts: {
    empty: { messages: "Aún no hay mensajes registrados.", deliveries: "Aún no hay reenvíos registrados." },
    by: { messages: "mensajes por estado", deliveries: "reenvíos por estado" },
  },

  page: {
    title: "Estado",
    kicker: "Gateway",
    gatewayStatus: "Estado del gateway: ",
    traffic: "El tráfico de un vistazo",
    events: {
      kicker: "Eventos",
      caption: "eventos recibidos",
      aria: (count: number) => `${count} eventos recibidos`,
      fromPeople: (count: number) => plural("es", count, { zero: "ninguno procede de personas", one: `${count} de una persona`, other: `${count} de personas` }),
    },
    messages: { kicker: "Mensajes", caption: "mensajes enviados", aria: (count: number) => `${count} mensajes enviados` },
    undelivered: {
      kicker: "No entregados · 24 h",
      caption: (sends: number) => plural("es", sends, { zero: "sin envíos", one: "de 1 envío", other: `de ${sends} envíos` }),
      aria: (count: number, sends: number) =>
        `Sin entregar en las últimas 24 horas: ${count} de ${sends} ${plural("es", sends, { one: "envío", other: "envíos" })}`,
      otherReason: "Otro motivo",
      noNumber: "sin número",
      byReason: "No entregados, por motivo",
      byNumber: "No entregados, por número",
      ratio: (count: number, sends: number) => `${count} de ${sends}`,
    },
    forwards: { kicker: "Reenvíos", caption: "lotes a tu servidor", aria: (count: number) => `${count} lotes de reenvío` },
    connection: {
      title: "Conexión",
      wabaId: "WABA ID",
      phoneNumberId: "ID del número de teléfono",
      displayPhone: "Teléfono visible",
      connectedAt: "Conectado el",
    },
    scope: {
      title: "Ámbito",
      mode: "Modo",
      accountScoped: "Por cuenta",
      account: "Cuenta",
      accountId: "ID de la cuenta",
      selectedWaba: "WABA seleccionada",
      registered: "WABAs y teléfonos registrados",
      selected: "seleccionada",
      notLabelled: "sin etiqueta",
    },
  },

  health: {
    generic: {
      degraded: "El gateway funciona con la capacidad reducida.",
      unhealthy: "Falla el reenvío a tu servidor.",
    },
    readiness: {
      send_blocked: "Meta está rechazando los envíos de este número.",
      disconnected: "Este número está desconectado de Eccos.",
    },
    circuitOpen: "Falla el reenvío a tu servidor; se reintenta automáticamente.",
    checkWebhooks: "Revisar webhooks",
    batchFailed: (time: string) => `El lote de reenvío de las ${time} falló tras todos los reintentos. Revisa tu servidor y reinténtalo.`,
    openQueue: "Abrir la cola de reenvío",
    forwardingDelayed: "El reenvío a tu servidor se retrasa y se está reintentando.",
    sendsFailing: (count: number) =>
      plural("es", count, {
        one: `${count} mensaje no llegó a Meta en la última hora.`,
        other: `${count} mensajes no llegaron a Meta en la última hora.`,
      }),
    openFailedMessages: "Abrir los mensajes fallidos",
    retryable: (count: number) =>
      plural("es", count, {
        one: `El reenvío funciona bien; aún se puede reintentar ${count} lote anterior.`,
        other: `El reenvío funciona bien; aún se pueden reintentar ${count} lotes anteriores.`,
      }),
    setTarget: "Configurar un destino de reenvío",
    openNumbers: "Abrir números",
  },

  held: {
    count: (pending: number) =>
      plural("es", pending, {
        one: `${pending} evento espera un destino de reenvío.`,
        other: `${pending} eventos esperan un destino de reenvío.`,
      }),
    sentence: (pending: number, retentionDays: number | null | undefined) => {
      const deadline = retentionDays ? `${retentionDays} días después de llegar` : "cuando termine su plazo de retención";
      return plural("es", pending, {
        one: `${pending} evento espera un destino de reenvío. Guarda uno y se envía enseguida. Se borra ${deadline}.`,
        other: `${pending} eventos esperan un destino de reenvío. Guarda uno y se envían enseguida. Cada uno se borra ${deadline}.`,
      });
    },
    setTarget: "Configurar un destino de reenvío",
  },
};
