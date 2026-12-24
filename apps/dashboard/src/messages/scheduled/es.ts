import { formatNumber, plural } from "../../i18n/format";
import type { ScheduledCopy } from "./en";

const n = (value: number) => formatNumber("es", value);

export const es: ScheduledCopy = {
  locale: "es",
  title: "Envíos programados",
  kicker: "Envíos",
  guide: "Guía de envíos programados",

  states: {
    pending: "pendiente",
    sending: "enviando",
    sent: "enviado",
    failed: "fallido",
    unknown: "desconocido",
    cancelled: "cancelado",
    held: "retenido",
  },
  tabsAria: "envíos programados por estado",
  intro:
    "Una plantilla para una persona a una hora fija, bajo una clave de tu sistema. Un envío pendiente sale a su hora, o caduca.",
  pausedNote: (pending: number) =>
    `Los envíos están en pausa en este espacio de trabajo. ${plural("es", pending, { one: "El envío pendiente espera", other: `Los ${n(pending)} envíos pendientes esperan` })}, y los que no hayan salido al llegar su caducidad no se envían.`,
  schedule: "Programar un envío",
  scheduledFor: (when: string) => `Programado para el ${when}`,
  soonest: "Más próximos",
  showPending: "Ver pendientes",

  columns: {
    sendAt: "Se envía",
    key: "Clave",
    to: "Para",
    template: "Plantilla",
    attempts: "Intentos",
    outcome: "Resultado",
    phone: "Teléfono",
    actions: "Acciones",
  },
  cancel: "Cancelar",
  keyTitle: (created: string, updated: string) => `creado ${created} · actualizado ${updated}`,
  expired: "caducado",
  unknownOutcome: "resultado desconocido",
  expires: (clock: string) => `caduca a las ${clock}`,
  expiresOn: (day: string, clock: string) => `caduca el ${day}, ${clock}`,

  empty: {
    pending: { label: "NADA PENDIENTE", description: "No hay envíos esperando para salir. Los que terminaron están en las otras pestañas." },
    sending: { label: "NADA SE ESTÁ ENVIANDO", description: "No hay ningún envío saliendo ahora mismo." },
    sent: { label: "AÚN NO SE HA ENVIADO NADA", description: "Aquí aparecen los envíos que salieron." },
    failed: { label: "SIN ENVÍOS FALLIDOS", description: "Meta no ha rechazado ni ha caducado ningún envío programado." },
    unknown: { label: "SIN RESULTADOS DESCONOCIDOS", description: "Todos los envíos que se intentaron recibieron respuesta de Meta." },
    cancelled: { label: "NINGUNO CANCELADO", description: "No se ha cancelado ningún envío programado." },
    noMatches: { label: "SIN COINCIDENCIAS", description: "No quedan envíos programados en esta página.", back: "← volver a la primera página" },
  },

  firstRun: {
    label: "Aún no hay envíos programados",
    title: "Envía una plantilla a la hora que elijas",
    lede: "Una plantilla aprobada para una persona a una hora fija: un recordatorio de cita, un aviso de renovación, un seguimiento. Tu sistema de reservas lo programa, lo mueve y lo cancela; Eccos lo envía a su hora.",
    hint: "¿No tienes sistema de reservas? Programa uno a mano: una plantilla, una persona, una hora.",
    doorSentence: "Una petición por recordatorio, bajo tu propio id.",
    schedule: "programar",
    move: "mover",
    cancel: "cancelar",
    fullRequest: "La petición completa · programar un envío",
    footnote: "Cada envío se programa de uno en uno, con hasta 90 días de antelación. Nada se repite por sí solo.",
  },

  example: {
    bookedTitle: "Se reserva una cita",
    bookedNote: "Tu sistema programa el recordatorio con el id de la cita.",
    bookedDay: "vie 20 nov, 09:00",
    movedTitle: "La cita se mueve",
    movedNote: "Mismo id, hora nueva. Si la cancelas, no se envía nada.",
    movedDay: "sáb 21 nov, 11:30",
    was: "antes",
    sentTitle: "Ana lo recibe a su hora",
    sentNote: "A su hora o nunca: un envío que no puede salir en la hora siguiente no se envía.",
    business: "Tu negocio",
    body: "Hola {{1}}, te recordamos tu cita de hoy a las {{2}}.",
    values: { 1: "Ana", 2: "13:30" },
  },

  cancelDialog: {
    title: "¿Cancelar este envío programado?",
    keep: "Mantenerlo",
    confirm: "Cancelar envío",
    busy: "Cancelando…",
    copy: (to: string, day: string, clock: string, zone: string) =>
      `No se enviará a ${to} el ${day} a las ${clock} ${zone}. Se puede volver a programar con la misma clave.`,
    tooLate: "Demasiado tarde para cancelar",
    alreadyEnded: (phrase: string) => `Ya terminó: ${phrase}.`,
    ended: {
      sending: "se está enviando",
      sent: "se envió",
      expired: "caducó",
      failed: "falló",
      unknown: "tiene un resultado desconocido",
      pending: "pendiente",
      cancelled: "cancelado",
    },
  },

  sheet: {
    title: "Programar un envío",
    description: "Una plantilla aprobada, para una persona, a la hora que elijas.",
    emptyTemplates: "Solo se puede programar una plantilla aprobada. Aquí aparecen las plantillas aprobadas.",
    changeTemplate: "Cambiar de plantilla",
    submit: "Programar",
    submitFor: (when: string) => `Programar para el ${when}`,
    notScheduled: "No programado",
    fileTooEarly: (days: number) =>
      `Meta guarda ${days} días los archivos subidos y este envío podría salir más tarde. Elige una fecha anterior, o quita el archivo y pega un enlace público.`,
    couldNotComplete: "La consola no pudo completar la petición. Revisa la lista antes de intentarlo de nuevo.",
  },

  when: {
    heading: "Cuándo",
    day: "Día",
    time: "Hora",
    ifDelayed: "Si se retrasa",
    notSentAfter: (label: string) => `No se envía pasados ${label}`,
    delays: ["15 minutos", "1 hora", "3 horas", "1 día", "7 días"],
    change: "Cambiar",
    delayNote: "Si Eccos no puede enviarlo para entonces, no se envía.",
    key: "Clave",
    keyTitle: "De 1 a 128 letras, dígitos y . _ : -",
    keyNote:
      "Identifica este envío en la lista. No uses un nombre ni un número de teléfono: la clave aparece en direcciones y en líneas de auditoría.",
    zoneName: (city: string) => `Hora de ${city}`,
    dstSkipped: (time: string, date: string, zone: string, resolved: string) =>
      `Las ${time} no existen el ${date} en ${zone}; se enviará a las ${resolved}.`,
    dstTwice: (time: string, date: string, zone: string, zoneName: string) =>
      `Las ${time} ocurren dos veces el ${date} en ${zone}; se enviará la primera vez, a las ${time} ${zoneName}.`,
  },

  problems: {
    pickWhen: "Elige un día y una hora.",
    past: "Elige una hora futura. Para enviarlo ahora, usa Enviar prueba en la plantilla.",
    tooFar: (until: string) => `Un envío se puede programar con hasta 90 días de antelación (hasta el ${until}).`,
    countryCode: "Incluye el prefijo de país, empezando por +.",
  },

  failure: {
    keyExists: (existing: { status: string; when: string } | null) =>
      `Ya existe un envío con esta clave${existing ? ` (${existing.status} para el ${existing.when})` : ""}. Elige otra clave.`,
    invalidTime: "Esa hora no se puede programar.",
    invalidRequest: "Eccos rechazó esta petición.",
    accountSuspended: "Eccos ha suspendido este espacio de trabajo, así que no se puede programar nada.",
    wabaSuspended: "Eccos ha suspendido esta cuenta de WhatsApp Business, así que no se puede programar nada desde ella.",
    bulkPaused: (reason: string | null) =>
      reason === "meta_368"
        ? "Meta ha bloqueado temporalmente esta cuenta por incumplir sus políticas, así que los envíos programados están en pausa hasta que el soporte de Eccos la levante. No se programó nada."
        : "Meta califica uno de los números de esta cuenta con calidad baja, así que los envíos programados están en pausa hasta que se recupere. No se programó nada.",
    relayOnly: "Este espacio de trabajo no guarda el contenido de los mensajes, así que no se puede programar nada.",
    subscriptionRequired: "Los envíos están en pausa en este espacio de trabajo, así que no se puede programar nada.",
    noPhone: "Este número ya no está conectado a la cuenta.",
    tooManyPending: "Esta cuenta ya tiene 50.000 envíos pendientes, que es el límite.",
    templateNotApproved: (template: string, status: string | null) =>
      `${template} ya no está aprobada: Meta ahora la muestra como ${status ?? "no aprobada"}. No se programó nada.`,
    templateNotFound: (template: string) => `Meta ya no muestra ${template}. No se programó nada.`,
    templatesUnreachable: "Eccos no pudo comprobar la plantilla con Meta. No se programó nada. Inténtalo de nuevo.",
  },
};
