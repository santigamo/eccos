import { formatNumber, plural } from "../../i18n/format";
import type { BroadcastsCopy } from "./en";

const n = (value: number) => formatNumber("es", value);

export const es: BroadcastsCopy = {
  locale: "es",
  title: "Difusiones",
  detailTitle: "Difusión",
  kicker: "Envíos",
  guide: "Guía de envíos masivos",
  newBroadcast: "Nueva difusión",
  back: "← Difusiones",

  states: {
    sending: "enviando",
    completed: "completada",
    cancelled: "cancelada",
    halted: "detenida",
    paused: "en pausa",
    queued: "en cola",
    sent: "enviado",
    failed: "fallido",
    unknown: "desconocido",
    unknownOutcome: "resultado desconocido",
  },
  waiting: (count: number) => `${n(count)} en espera`,
  block: {
    paused: "Los envíos están en pausa en este espacio de trabajo, así que no se puede iniciar una difusión.",
    setup: "Las difusiones se inician desde la consola cuando este espacio de trabajo tiene una suscripción.",
  },

  list: {
    columns: {
      broadcast: "Difusión",
      created: "Creada",
      state: "Estado",
      recipients: "Destinatarios",
      sent: "Enviados",
      delivered: "Entregados",
      read: "Leídos",
      failed: "Fallidos",
      phone: "Teléfono",
    },
    unknownCount: (count: number) => `${n(count)} desconocidos`,
    intro: "Una plantilla aprobada para hasta 10.000 personas. Eccos reparte los envíos a su ritmo e informa de cada destinatario aquí.",
    noMore: { label: "NO HAY MÁS DIFUSIONES", description: "No hay difusiones anteriores.", back: "Volver a las más recientes" },
    firstRun: {
      label: "Aún no hay difusiones",
      title: "Envía una plantilla a toda tu lista",
      lede: "Trae una lista de hasta 10.000 personas y Eccos envía a cada una su propio mensaje: una oferta, un pedido listo, un cambio de horario.",
      doorSentence: "Tu sistema envía la plantilla y la lista en una sola petición.",
      hint: "Pega una lista o sube un CSV. Necesitas una plantilla aprobada por Meta.",
      fullRequest: "La petición completa · se muestra un destinatario",
      footnote:
        "Una difusión empieza en cuanto Eccos acepta la petición. Puedes cancelarla aquí mientras se envía; los mensajes ya enviados no se pueden retirar.",
    },
    example: {
      listTitle: "Tu lista",
      listNote: "Tu sistema envía la lista en una sola petición.",
      headers: ["teléfono", "nombre", "recogida"],
      rows: [
        ["+34 600 111 222", "Ana", "el viernes"],
        ["+34 600 333 444", "Luis", "el sábado"],
      ],
      more: (count: number) => `… ${n(count)} filas más`,
      messageTitle: "Un mensaje por fila",
      messageNote: "Cada persona recibe la plantilla con sus propios datos.",
      business: "Tu negocio",
      body: "Hola {{1}}, tu pedido está listo. Puedes recogerlo {{2}}.",
      values: { 1: "Ana", 2: "el viernes" },
      reportTitle: "El informe",
      reportNote: "Quién lo recibió, quién lo leyó y a quién falló y por qué.",
      report: [
        ["Destinatarios", n(2431)],
        ["Enviados", n(1170)],
        ["Entregados", n(1102)],
      ],
      reportRead: `${n(640)} leídos · ${n(1241)} en cola ·`,
      reportFailed: `${n(20)} fallidos`,
    },
  },

  detail: {
    cancel: "Cancelar difusión",
    filterLabel: "Filtrar destinatarios por estado",
    allRecipients: "todos los destinatarios",
    columns: { seq: "N.º", to: "Para", state: "Estado", attempts: "Intentos", message: "Mensaje", error: "Error" },
    recipients: "Destinatarios",
    first: "Primera",
    noMatches: { label: "SIN COINCIDENCIAS", description: "Ningún destinatario coincide con esta vista.", clear: "Quitar el filtro" },
    noRecipients: { label: "SIN DESTINATARIOS", description: "Esta difusión no tiene destinatarios." },
    notFound: {
      label: "DIFUSIÓN NO ENCONTRADA",
      description: "Puede que pertenezca a otro espacio de trabajo o que el plazo de conservación del contenido la haya eliminado.",
      back: "Volver a las difusiones",
    },
    stopped: (reason: string | null) => `Detenida: ${reason ?? "el gateway detuvo esta difusión"}`,
    pausedNote: (queued: number) =>
      `Los envíos están en pausa en este espacio de trabajo. Los ${n(queued)} destinatarios en cola esperan; no se pierde nada. La difusión continúa sola cuando la suscripción esté activa.`,
    totals: "Totales de la difusión",
    countsAria: "destinatarios por estado",
    recipientsKicker: "Destinatarios",
    noDuplicates: "sin duplicados",
    duplicatesSkipped: (count: number) =>
      `${n(count)} ${plural("es", count, { one: "duplicado omitido", other: "duplicados omitidos" })}`,
    sentKicker: "Enviados",
    sentCaption: "Eccos → Meta aceptado",
    deliveredKicker: "Entregados",
    deliveredCaption: (read: number, failed: number) => `${n(read)} leídos · ${n(failed)} fallidos tras el envío`,
    created: "Creada",
    paced: (perMinute: number) => `a un ritmo de hasta ${n(perMinute)} por minuto`,
    finished: "terminada",
    phone: "teléfono",
    id: "id",
  },

  cancelDialog: {
    title: "¿Cancelar esta difusión?",
    keep: "Seguir enviando",
    confirm: "Cancelar difusión",
    busy: "Cancelando…",
    confirmCopy: (queued: number, sending: number, sent: number) =>
      `No se enviará mensaje a los ${n(queued)} destinatarios en cola.${sending > 0 ? ` Los ${n(sending)} que se están enviando ahora aún pueden salir.` : ""} Los ${n(sent)} ya enviados se quedan enviados. Una difusión cancelada no se puede reanudar.`,
    tooLate: "Demasiado tarde para cancelar",
    alreadyEnded: (state: string) => `Ya terminó: ${state}.`,
  },

  compose: {
    title: "Nueva difusión",
    reviewTitle: "Revisar difusión",
    back: "Difusiones",
    edit: "Editar",
    broadcastsLink: "Difusiones ↗",
    preview: "Vista previa",
    business: "Tu negocio",
    messageTitle: "Mensaje",
    messageNote: "Una plantilla aprobada, enviada a todos los de la lista.",
    recipientsTitle: "Destinatarios",
    recipientsNote: (max: number) => `Una fila por persona. Hasta ${n(max)} filas.`,
    nothingSent: "No se envía nada hasta que confirmes en el siguiente paso.",
    cancel: "Cancelar",
    review: "Revisar difusión",
    templatesUnreadable: "Eccos no pudo leer tus plantillas de Meta. Recarga la página para intentarlo de nuevo.",
    discard: {
      title: "¿Descartar esta difusión?",
      submitting: "Esta difusión aún se está iniciando. Si sales ahora, pierdes la respuesta de Eccos; puede que ya esté en marcha.",
      idle: "No se ha enviado nada. La lista no se guarda en ningún sitio.",
    },
    started: (count: number) => `Difusión iniciada · ${n(count)} ${plural("es", count, { one: "destinatario", other: "destinatarios" })}`,
    noTemplates: "Una difusión necesita una plantilla aprobada por Meta. Todavía no tienes ninguna.",
    newTemplate: "Nueva plantilla",
    template: "Plantilla",
    chooseTemplate: "Elige una plantilla",
    notAvailable: "No disponibles aquí",
    openTemplate: "Abrir plantilla ↗",
    onlyApproved: "Solo se muestran las plantillas aprobadas por Meta.",
    others: (count: number) => ` ${count === 1 ? "Otra está" : `Otras ${count} están`} en revisión o rechazadas.`,
    quality: (quality: string) =>
      `Meta valora la calidad de esta plantilla como ${quality}. Enviarla a una lista puede hacer que se pause, y eso detiene la difusión.`,
    from: "Desde",
    name: "Nombre",
    namePlaceholder: "Recogidas del viernes",
    nameNote: "Opcional. Solo lo ve tu equipo.",
    header: {
      image: {
        label: "cabecera de imagen",
        aria: "enlace de la cabecera de imagen",
        note: "Un enlace público a la imagen. Meta la descarga al enviar cada mensaje. Todos reciben la misma.",
      },
      video: {
        label: "cabecera de vídeo",
        aria: "enlace de la cabecera de vídeo",
        note: "Un enlace público al vídeo. Meta lo descarga al enviar cada mensaje. Todos reciben el mismo.",
      },
      document: {
        label: "cabecera de documento",
        aria: "enlace de la cabecera de documento",
        note: "Un enlace público al documento. Meta lo descarga al enviar cada mensaje. Todos reciben el mismo.",
      },
    },
    note: {
      noSender: "Esta cuenta de WhatsApp Business aún no tiene ningún número de teléfono desde el que enviar.",
      chooseTemplateAndList: "Elige una plantilla y añade tu lista.",
      chooseTemplate: "Elige una plantilla para continuar.",
      addList: "Añade tu lista para continuar.",
      tooManyRows: (rows: number, max: number) =>
        `Esta lista tiene ${n(rows)} filas. Una difusión admite hasta ${n(max)}: divídela en dos.`,
      choosePhoneColumn: "Elige la columna que contiene los números de teléfono.",
      chooseColumn: (label: string) => `Elige una columna para ${label}.`,
      addHeaderLink: {
        image: "Añade el enlace de la imagen de la cabecera.",
        video: "Añade el enlace del vídeo de la cabecera.",
        document: "Añade el enlace del documento de la cabecera.",
      },
      nothingSendable: "Ninguna fila de esta lista se puede enviar. Revisa la columna del teléfono.",
      tooLarge: "Esta lista es demasiado grande para enviarla como una sola difusión. Divídela en dos.",
      willSend: (sendable: number, total: number, time: string) =>
        `Se enviarán ${n(sendable)} de ${n(total)} filas, en unos ${time}.`,
      tick: "Marca la casilla de consentimiento para enviar.",
    },
    minutes: (minutes: number) => `${minutes} min`,
    hoursMinutes: (hours: number, minutes: number) => `${hours} h${minutes ? ` ${minutes} min` : ""}`,
    actions: {
      send: (count: number) => `Enviar a ${n(count)} ${plural("es", count, { one: "destinatario", other: "destinatarios" })}`,
      starting: "Iniciando…",
      test: "Enviar antes una prueba",
    },
    rowNoun: "Fila",
    recipientNoun: "Destinatario",
    previewOf: (noun: string, index: number, total: number) => `Vista previa · ${noun} ${n(index)} de ${n(total)}`,
    previewBare: "Vista previa",
    step: {
      Row: { previous: "Fila anterior", next: "Fila siguiente" },
      Recipient: { previous: "Destinatario anterior", next: "Destinatario siguiente" },
    },
    to: "Para",
  },

  failure: {
    nothingSent: "No se envió nada.",
    invalidRecipients: (refused: number, capped: boolean) =>
      `Eccos rechazó ${capped ? "al menos 100" : n(refused)} filas de esta lista. No se envió nada.`,
    invalidRequest: "No se pudo crear la difusión. No se envió nada.",
    accountSuspended: "Eccos ha suspendido este espacio de trabajo. No se envió nada.",
    wabaSuspended: "Eccos ha suspendido esta cuenta de WhatsApp Business. No se envió nada.",
    bulkPaused: (reason: string | null) =>
      reason === "meta_368"
        ? "Meta ha bloqueado temporalmente esta cuenta por incumplir sus políticas, así que las difusiones están en pausa hasta que el soporte de Eccos la levante. No se envió nada."
        : "Meta califica uno de los números de esta cuenta con calidad baja, así que las difusiones están en pausa hasta que se recupere. Los mensajes a una sola persona se siguen enviando. No se envió nada.",
    relayOnly: "Este espacio de trabajo no guarda el contenido de los mensajes, así que no puede enviar difusiones. No se envió nada.",
    subscriptionRequired: "Los envíos están en pausa en este espacio de trabajo. No se envió nada.",
    setupWindow: "Las difusiones se inician desde la consola cuando este espacio de trabajo tiene una suscripción. No se envió nada.",
    noPhone: (sender: string) => `${sender} ya no está conectado a esta cuenta. No se envió nada.`,
    tooManyRunning: (max: number) =>
      `Ya hay ${n(max)} difusiones en marcha en esta cuenta de WhatsApp Business. Espera a que termine una o cancela alguna. Tu lista sigue aquí.`,
    tooLarge: "Esta lista es demasiado grande para enviarla como una sola difusión. Divídela en dos.",
    templateNotApproved: (template: string, status: string | null) =>
      `${template} ya no está aprobada: Meta ahora la muestra como ${status ?? "no aprobada"}. No se envió nada.`,
    templateNotFound: (template: string) => `${template} ya no existe en Meta. No se envió nada.`,
    templateUnsupported: (template: string) => `${template} tiene partes que la consola no puede enviar. No se envió nada.`,
    parameterMismatch: "Las variables de esta plantilla han cambiado desde que abriste la página. No se envió nada.",
    keyReused:
      "Esta revisión ya se usó para otra difusión. Mira en Difusiones y, después, edita la lista para empezar una nueva.",
    templatesUnreachable: "Eccos no pudo comprobar la plantilla con Meta. No se envió nada.",
    earlierAttempt: "Puede que un intento anterior haya empezado. Mira en Difusiones antes de volver a enviar.",
    noAnswer: "Eccos no ha respondido. Puedes reintentar sin miedo: no se iniciará una segunda difusión.",
    actions: {
      edit: "Volver a editar",
      retry: "Reintentar",
      reload: "Recargar la plantilla",
      numbers: "Abrir Números",
      broadcasts: "Ver difusiones ↗",
      template: "Abrir plantilla ↗",
    },
  },

  review: {
    summary: "Resumen de la difusión",
    recipients: "Destinatarios",
    ofRows: (total: number) => `de las ${n(total)} filas de tu lista`,
    skipped: "Omitidas",
    everyRow: "se enviarán todas las filas",
    reasons: {
      duplicate: (count: number) => `${n(count)} ${plural("es", count, { one: "duplicada", other: "duplicadas" })}`,
      invalid: (count: number) => `${n(count)} ${plural("es", count, { one: "número no válido", other: "números no válidos" })}`,
      missing: (count: number) => `${n(count)} ${plural("es", count, { one: "valor ausente", other: "valores ausentes" })}`,
      too_long: (count: number) => `${n(count)} ${plural("es", count, { one: "valor demasiado largo", other: "valores demasiado largos" })}`,
    },
    downloadCsv: "Descargar CSV",
    estimated: "Tiempo estimado",
    pace: (perMinute: number, doneAt: string) =>
      `a ${n(perMinute)} por minuto · terminará hacia las ${doneAt}, más tarde si Meta lo ralentiza`,
    whatWillBeSent: "Qué se enviará",
    rows: { name: "Nombre", template: "Plantilla", from: "Desde", starts: "Inicio", values: "Valores", limit: "Límite de Meta", cost: "Coste" },
    asSoon: "En cuanto confirmes",
    cannotRecall: "Los mensajes enviados no se pueden retirar. Puedes cancelar el resto mientras se envía.",
    tooManyRunning: (running: number) =>
      `Ya hay ${n(running)} difusiones en marcha en esta cuenta de WhatsApp Business, el máximo a la vez: esta se rechazará hasta que termine alguna.`,
    cleaned: (count: number) =>
      `${n(count)} ${plural("es", count, { one: "celda tiene", other: "celdas tienen" })} saltos de línea, tabulaciones o muchos espacios seguidos, que Meta rechaza: se envían como un solo espacio.`,
    limit: "Meta limita a cuántas personas puede escribir una empresa en 24 horas. Lo que pase del límite lo rechaza, y aquí aparece como fallido.",
    limitLink: "Consulta tu límite en el Administrador de WhatsApp",
    cost: "Eccos no cobra nada por mensaje. Meta factura cada mensaje entregado a tu cuenta de WhatsApp Business.",
    costLink: "Precios de Meta",
    consent: {
      title: "Consentimiento",
      note: "Se pide porque es una plantilla de marketing.",
      policy:
        "Meta solo permite mensajes de marketing a personas que han aceptado recibirlos. Los bloqueos y las denuncias bajan la valoración de calidad de este número y pueden pausar la plantilla.",
      optOut: "Eccos no guarda ninguna lista de bajas: quita antes de enviar a quien te haya pedido que pares.",
      label: "Todas las personas de esta lista aceptaron recibir mensajes de WhatsApp nuestros.",
    },
  },

  input: {
    paste: "Pega filas de Excel o Google Sheets, o escribe un número de teléfono por línea.",
    placeholder: "+34 600 111 222\tAna\tviernes\n+34 600 333 444\tLuis\tsábado",
    chooseFile: "Elegir un archivo CSV",
    orDrop: "o suéltalo en el recuadro.",
    useRows: "Usar estas filas",
    example: "Descargar un archivo de ejemplo para esta plantilla",
    staysHere: "Tu lista se queda en esta pestaña del navegador hasta que la envíes.",
    refusals: {
      spreadsheet:
        "Este es un archivo de hoja de cálculo y la consola no puede leerlo. Copia las celdas y pégalas aquí, o exporta la hoja como CSV.",
      tooLarge: (megabytes: number) =>
        `Este archivo pesa ${megabytes} MB. Una lista de 10.000 filas suele ocupar menos de 1 MB. Comprueba que es el archivo correcto.`,
      tooManyRows: (rows: number, max: number) =>
        `Esta lista tiene ${n(rows)} filas. Una difusión admite hasta ${n(max)}. Divídela en dos archivos y envía dos difusiones.`,
      unclosedQuote: (line: number) =>
        `Unas comillas abiertas en la línea ${n(line)} no se cierran al final de la fila, así que las filas se mezclarían y una persona podría recibir los datos de otra. Corrige esa línea e inténtalo de nuevo.`,
      empty: "La consola no pudo leer ninguna fila.",
    },
  },

  mapping: {
    pastedList: "Lista pegada",
    rowsColumns: (rows: number, columns: number) =>
      `${n(rows)} ${plural("es", rows, { one: "fila", other: "filas" })} · ${n(columns)} ${plural("es", columns, { one: "columna", other: "columnas" })}`,
    header: "La primera fila es un encabezado",
    replace: "Reemplazar",
    headings: ["Lo que necesita la plantilla", "Columna de tu lista", "La fila 1 dice"],
    phoneNumber: "Número de teléfono",
    columnFor: (label: string) => `Columna para ${label}`,
    empty: "(vacía)",
    chooseColumn: "Elige una columna",
    sameText: "El mismo texto para todos",
    example: (value: string) => `p. ej. ${value}`,
    textFor: (label: string) => `Texto para ${label}`,
    noCode: (count: number) => `${n(count)} ${plural("es", count, { one: "número no tiene", other: "números no tienen" })} prefijo de país`,
    takes: (count: number, country: string) =>
      `${n(count)} ${plural("es", count, { one: "toma", other: "toman" })} el prefijo de ${country}; el resto no son números válidos de ${country} y se omiten. Un prefijo equivocado escribe a un desconocido en otro país.`,
    chooseCountry: "Elige su país, o se omiten. Un prefijo equivocado escribe a un desconocido en otro país.",
    add: "Añadir",
    countryCode: "Prefijo de país",
    choose: "Elegir",
    decimals: (count: number) =>
      `${n(count)} ${plural("es", count, { one: "número termina", other: "números terminan" })} en .00, que una hoja de cálculo añade a una columna numérica: se lee sin eso. La próxima vez, da formato de texto a la columna.`,
    emptyRows: (count: number) => `${n(count)} ${plural("es", count, { one: "fila no tiene", other: "filas no tienen" })}`,
    emptyNote: "Meta rechaza un mensaje con un valor vacío.",
    textForEmpty: (label: string) => `Texto para ${label} vacío`,
    textPlaceholder: "Texto",
    whenEmpty: (label: string) => `Cuando ${label} está vacío`,
    useText: "Usar este texto",
    skipRow: "Omitir la fila",
  },

  table: {
    all: "Todas",
    willSend: "Se enviarán",
    skipped: "Omitidas",
    rowsByState: "Filas por estado",
    fifth: "Más de una quinta parte de esta lista no se enviará. Revisa la columna del teléfono y el prefijo de país.",
    downloadSkipped: (count: number) =>
      `Descargar ${plural("es", count, { one: "la fila omitida", other: `las ${n(count)} filas omitidas` })} (CSV)`,
    row: "Fila",
    to: "Para",
    check: "Comprobación",
    empty: "vacío",
    inPreview: "En la vista previa",
    noRows: "No hay filas en esta vista.",
    range: (from: number, to: number, total: number) => `Filas ${n(from)}–${n(to)} de ${n(total)}. Haz clic en una fila para ver su mensaje.`,
    previous: "Filas anteriores",
    next: "Filas siguientes",
    previewRow: (row: number) => `Ver la fila ${row} en la vista previa`,
    tags: {
      duplicate: "duplicada",
      invalid: "número no válido",
      missing: "valor ausente",
      too_long: "demasiado largo",
    },
  },

  row: {
    missing: (label: string) => `falta un valor para ${label}`,
    tooLongValue: "un valor tiene más de 1.024 caracteres",
    tooBig: "sus valores juntos pesan más de 8 KB",
    duplicate: (row: number) => `mismo número que la fila ${row}`,
  },
  csv: { column: (index: number) => `columna ${index}`, reason: "motivo", missingValue: "valor ausente" },

  phone: {
    problems: {
      excel: "Excel lo reescribió",
      letters: "letras en el número",
      too_short: "demasiado corto",
      too_long: "demasiado largo",
      invalid: "número no válido",
      no_phone: "sin número de teléfono",
      no_code: "sin prefijo de país",
      ambiguous: "sin prefijo de país",
    },
    excel: (raw: string) => `Excel convirtió este número en ${raw}. Da formato de texto a la columna y exporta de nuevo.`,
    noPhone: "Sin número de teléfono",
    notValidFor: (where: string) => `No es un número válido de ${where}`,
    notAPhone: "No es un número de teléfono",
    ambiguous: "Sin prefijo de país, y también podría ser un número de otro país. Escríbelo con su prefijo +.",
    noCodeCountry: (country: string) => `Sin prefijo de país, y no es un número válido de ${country}`,
    noCodeNone: "Sin prefijo de país, y no hay país elegido para los números sin prefijo",
  },

  buttonLink: (index: number) => `Enlace del botón ${index}`,
};
