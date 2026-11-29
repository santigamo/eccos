import type { ReactNode } from "react";
import { plural } from "../../i18n/format";
import type { BillingCopy, Strong } from "./en";

const ORDINALS = ["primer", "segundo", "tercer", "cuarto", "quinto", "sexto", "séptimo", "octavo", "noveno", "décimo"];

export const es: BillingCopy = {
  page: { title: "Facturación", kicker: "Espacio de trabajo", notEnabled: "La facturación no está activada en esta consola." },

  panel: {
    title: "Facturación",
    description: "Eccos Cloud se cobra por número conectado, nunca por mensaje.",
    status: "Estado",
    openBilling: "Abrir facturación",
    connectedNumbers: "Números conectados",
  },

  returned: {
    confirming: "Creem aún está confirmando el pago. Recarga esta página en unos segundos.",
    active: "Tu suscripción está activa. Ya puedes añadir números.",
  },

  status: {
    setup: "Aún sin suscripción",
    active: "Activa",
    past_due: "Pago fallido, reintentando",
    cancelled: "Cancelada, activa hasta que termine el periodo",
    paused: "En pausa",
    closed: "Sin suscripción activa",
    separate: "Facturado aparte",
    notNeeded: "No hace falta suscripción",
  },

  payment: {
    paid: "Pagado",
    pending: "Pendiente",
    refunded: "Reembolsado",
    partialRefund: "Reembolso parcial",
    chargedBack: "Contracargo",
    cancelled: "Cancelado",
    notPaid: "Sin pagar",
  },

  creemNote: "Abre la página segura de Creem, nuestro socio de pagos.",
  cardNote: "Añades tu tarjeta en la página segura de Creem, nuestro socio de pagos.",
  redirectFailed: "No se pudo abrir la facturación. Inténtalo de nuevo.",
  viewOnly: " · solo lectura",
  memberOnly: "Solo los propietarios y admins pueden cambiar la facturación. Pide a un propietario o admin de este espacio de trabajo que lo haga.",

  stages: {
    unconnected: {
      label: "Aún sin configurar",
      title: "Conecta tu primer número",
      body: "Tu primer número funciona sin suscripción. Te suscribes cuando ya haya pasado un mensaje por él.",
    },
    notActivated: {
      label: "Aún sin configurar",
      title: "Tu número está conectado, pero todavía no ha pasado ningún mensaje",
      body: (deadline: string | null, strong: Strong): ReactNode[] => [
        "Termina la configuración y envía o recibe un mensaje a través de Eccos.",
        ...(deadline ? [" Si no ha pasado antes del ", strong(deadline), ", el número se pausa hasta que te suscribas."] : []),
        " Terminar la configuración no requiere tarjeta.",
      ],
      notes: ["Suscribirte ahora es opcional.", "También puedes hacerlo después de tu primer mensaje."],
    },
    window: {
      label: "Ventana de configuración",
      title: "Tu número funciona. Suscríbete para mantenerlo en marcha.",
      body: (activated: string, ends: string, strong: Strong): ReactNode[] => [
        `Tu primer mensaje pasó el ${activated}. La ventana de configuración termina el `,
        strong(ends),
        " y no se puede alargar. Después, los envíos se detienen y los mensajes no se pasan a tu herramienta hasta que te suscribas. No se borra nada.",
      ],
    },
    earlyAccess: {
      label: "Acceso anticipado",
      title: (days: number) =>
        `El acceso anticipado termina en ${plural("es", days, { one: `${days} día`, other: `${days} días` })}. Suscríbete para seguir enviando.`,
      body: (date: string, strong: Strong): ReactNode[] => [
        "El ",
        strong(date),
        " los envíos se detienen y los mensajes no se pasan a tu herramienta hasta que te suscribas. No se borra nada.",
      ],
    },
    active: {
      label: "Activa",
      titleManager: "Tu suscripción está activa. Todo funciona.",
      titleMember: "La suscripción está activa. Todo funciona.",
      body: (numbers: number, price: string, next: string | null) =>
        `${plural("es", numbers, { one: `${numbers} número`, other: `${numbers} números` })}, ${price} al mes + IVA.${next ? ` Próximo cobro el ${next}.` : ""}`,
    },
    pastDue: {
      label: "Pago fallido",
      title: "No se pudo cobrar tu último pago",
      body: (strong: Strong): ReactNode[] => [
        "No hemos podido cobrar tu tarjeta. Lo intentaremos de nuevo en unos días. ",
        strong("No se pausa nada: tus números siguen funcionando."),
        " Actualiza la tarjeta para que el próximo intento salga bien.",
      ],
      action: "Actualizar tarjeta",
    },
    cancelled: {
      label: "Cancelada",
      title: (ends: string | null) => (ends ? `Cancelada. Todo funciona hasta el ${ends}.` : "Cancelada. Todo funciona hasta que termine el periodo."),
      body: (ends: string | null) =>
        `Hasta entonces no cambia nada. ${ends ? `El ${ends}` : "Cuando termine"} tus números se pausan: los envíos se detienen y los mensajes no se pasan a tu herramienta. Los mensajes nuevos se siguen guardando y no se borra nada.`,
      action: "Mantener mi suscripción",
      note: "¿Has cambiado de idea? Puedes deshacerlo hasta poco antes de esa fecha.",
    },
    paused: { label: "En pausa", title: "Tu número está en pausa. No se ha borrado nada." },
    closed: { label: "Sin suscripción", title: "No hay ninguna suscripción activa. No se ha borrado nada." },
    pausedBody: {
      windowEnded: (date: string) => `La ventana de configuración terminó el ${date}.`,
      stopped: "Detenido por ahora:",
      stoppedBody: " el envío de mensajes y pasarlos a tu herramienta.",
      working: "Sigue funcionando:",
      workingBody: " los mensajes nuevos se guardan, puedes leerlo todo aquí y tu número sigue registrado en Meta.",
      note: "Todo vuelve a funcionar en cuanto te suscribas.",
    },
    separate: {
      label: "Facturado aparte",
      title: "Aquí no se cobra a este espacio de trabajo",
      body: "La organización que creó este espacio de trabajo lo paga. Puedes conectar números y usarlo todo. En esta página no hay nada que pagar ni configurar.",
      question: "¿Dudas sobre la factura? Pregunta a quien te invitó.",
    },
  },

  actions: {
    finishSetup: "Terminar configuración",
    startSubscription: "Empezar suscripción",
    startPrice: (price: string) => `Empezar suscripción · ${price}/mes`,
    addNumber: "Añadir un número",
  },

  timeLeft: (time: string) => `quedan ${time}`,
  daysLeft: (days: number) => `${plural("es", days, { one: `queda ${days} día`, other: `quedan ${days} días` })}`,
  units: { day: "d", hour: "h", minute: "min" },
  at: "a las",

  plan: {
    title: "Plan",
    descriptionSeparate: "Los números conectados a este espacio de trabajo.",
    description: "Pagas por cada número conectado. Eccos nunca cobra por mensaje.",
    number: "Número",
    countedAs: "Cuenta como",
    perMonth: "Al mes",
    firstNumber: "Primer número",
    extraNumber: "Número adicional",
    billedSeparately: "Facturado aparte",
    included: "Incluido",
    totalPerMonth: "Total al mes",
    vat: "+ IVA",
    separateNote: "Añadir un número no genera ningún cargo en esta página.",
    secondNeedsSubscription: "Un segundo número necesita antes la suscripción.",
    firstCosts: (price: string) => `Tu primer número cuesta ${price} al mes.`,
    keeps: (numbers: number, next: string) =>
      `Añadir ${ORDINALS[numbers] ? `un ${ORDINALS[numbers]} número` : "otro número"} mantiene el precio en ${next} al mes.`,
    adds: (numbers: number, added: string, next: string) =>
      `Añadir ${ORDINALS[numbers] ? `un ${ORDINALS[numbers]} número` : "otro número"} sumaría ${added}, así que serían ${next} al mes.`,
    tierFive: (flat: string) => `A partir de seis números el precio deja de subir: ${flat} al mes hasta quince.`,
    tierFifteen: (flat: string, next: string) => `Hasta quince números se quedan en ${flat} al mes; desde dieciséis son ${next} hasta cincuenta.`,
    tierFifty: (flat: string, each: string) => `Hasta cincuenta números se quedan en ${flat} al mes; a partir de cincuenta, cada uno suma ${each}.`,
  },

  nextCharge: {
    title: "Próximo cobro",
    cancelledDescription: "Has cancelado, así que no habrá más cobros.",
    description: "Se cobra una vez al mes, el mismo día.",
    retryingDescription: "Un pago fallido se reintenta solo. Mientras tanto no se pausa nada.",
    date: "Fecha",
    amount: "Importe",
    none: "Ninguno",
    noneEnds: (date: string) => `Ninguno. La suscripción termina el ${date}`,
    nothingMore: "No se cobrará nada más",
    retryDate: "Reintentamos en unos días",
    onSecurePage: "Se muestra en la página segura de Creem",
    plusVat: "más IVA",
  },

  card: {
    title: "Tarjeta y facturas",
    nothingYet: "Aún no hay nada que mostrar.",
    appearOnSubscribe: "Aparecen aquí cuando te suscribas.",
    appearBody: " Añades tu tarjeta en la página segura de Creem, nuestro socio de pagos. Eccos nunca la ve ni la guarda.",
    memberDescription: "Reservado a propietarios y admins.",
    memberStrong: "No puedes ver la tarjeta, las facturas ni la opción de cancelar.",
    memberBody: " Si necesitas una factura o quieres cambiar algo, pídeselo a un propietario o admin.",
  },

  paymentMethod: {
    title: "Método de pago",
    description: "Eccos nunca ve ni guarda el número de tu tarjeta.",
    card: "Tarjeta",
    keptByCreem: "Creem guarda tu tarjeta",
    update: "Actualizar tarjeta",
  },

  invoices: {
    title: "Facturas",
    description: "Una factura por cada pago, para tu gestor.",
    none: "Aún no hay pagos.",
    date: "Fecha",
    status: "Estado",
    amount: "Importe",
    pdf: "Los PDF están en la página segura de Creem, nuestro socio de pagos. Allí puedes añadir el nombre de tu empresa y tu número fiscal.",
    download: "Descargar facturas",
  },

  change: {
    description: "Los propietarios y admins pueden cambiar la facturación. El resto de miembros solo puede mirar.",
    priceTitle: "Cambios de precio",
    title: "Cambiar o cancelar",
    follows: "El precio sigue a tus números por sí solo.",
    followsBody: " Conecta un número y sube. Quita uno y baja desde el siguiente cobro. No hay ningún plan que elegir.",
    untilDate: (date: string) => `hasta el ${date}`,
    untilEnd: "hasta que termine el periodo",
    ifYouCancel: "Si cancelas",
    ifYouCancelBody: (until: string) =>
      `, todo sigue funcionando ${until}. Después tus números se pausan. No se borra nada y puedes volver cuando quieras.`,
    cancel: "Cancelar suscripción",
  },

  afterPayment: {
    title: "Cuando te suscribas",
    description: "Tus mensajes guardados esperan tu decisión.",
    strong: "Todo vuelve a funcionar de golpe.",
    before: " Los mensajes guardados mientras tanto esperan entonces en ",
    link: "Números",
    after: ", y tú decides si los pasas. Si tu herramienta responde a los clientes por su cuenta, podrían recibir respuestas tardías, así que no se envía nada hasta que hagas clic.",
  },
};
