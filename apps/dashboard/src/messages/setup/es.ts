import { plural } from "../../i18n/format";
import type { SetupCopy } from "./en";

export const es: SetupCopy = {
  page: { title: "Configura WhatsApp", kicker: "Primeros pasos" },
  done: "Hecho",
  continueToConsole: "Continuar a la consola",
  copyLabels: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },

  sample: { message: "Hola, esto es una prueba", reply: "¡Hola! Hemos recibido tu mensaje." },

  window: {
    locale: "es",
    units: { day: "d", hour: "h", minute: "min" },
    left: (count: string) => `quedan ${count}`,
    days: (n: number) => plural("es", n, { one: `${n} día`, other: `${n} días` }),
    earlyAccess: (days: string) => `El acceso anticipado termina en ${days}. Suscríbete para seguir enviando.`,
    at: (date: string, time: string) => `${date} a las ${time}`,
    stripEarly: "Acceso anticipado",
    stripWindow: "Periodo de configuración",
    subscribeNow: "Suscríbete ya para evitar una pausa.",
    pausesOn: (when: string) => `Los envíos y reenvíos se pausan el ${when}.`,
    pausesUnless: (when: string) => `Los envíos y reenvíos se pausan el ${when} si no te suscribes.`,
    startSubscription: "Iniciar suscripción",
  },

  paused: {
    title: "Suscríbete para reanudar y luego prueba",
    body: "Los envíos y reenvíos están en pausa, así que todavía no puede salir bien una prueba en vivo. Cuando la suscripción esté activa, vuelve aquí y prueba tu configuración.",
  },

  goal: {
    connected: "Conectado",
    title: "Tu número está conectado. ¿Qué quieres hacer primero?",
    intro: "Elige una opción para empezar. Las demás puedes añadirlas después.",
    notSure: "¿No lo tienes claro? Empieza por la primera. Lleva un minuto.",
    choices: {
      inbox: { title: "Solo responder desde Eccos", detail: "Lee y responde a tus chats de WhatsApp aquí, desde cualquier ordenador. No hay nada más que configurar." },
      tool: { title: "Conectarlo a mi herramienta", detail: "Cada mensaje nuevo llega a Make, n8n, Zapier o a tu propio sistema en el momento en que entra." },
      software: { title: "Enviar desde mi software", detail: "Tu programa envía mensajes de WhatsApp a través de Eccos. Mejor con un desarrollador a mano." },
    },
  },

  pick: {
    title: "¿Qué herramienta debe recibir tus mensajes?",
    intro: "Te mostraremos los clics exactos para ella.",
    later: "Puedes cambiar de herramienta más tarde, en Webhooks.",
    otherTitle: "Mi propio sistema u otra herramienta",
  },

  guides: {
    make: {
      name: "Make",
      nameCap: "Make",
      detail: "Montas escenarios uniendo bloques, sin código.",
      owner: "escenario",
      steps: [
        { text: "En Make, crea un escenario nuevo." },
        { text: "Añade el módulo llamado **Webhooks** y elige **Custom webhook**." },
        {
          text: "Haz clic en **Add**, ponle cualquier nombre y haz clic en **Copy address to clipboard**.",
          note: "Make muestra un enlace que empieza por `https://hook`. Ese enlace es la dirección.",
        },
      ],
      listen: "Deja Make abierto y haz clic en **Run once** para que escuche.",
      fix: "En Make, comprueba que el escenario está activado o haz clic en **Run once**.",
    },
    n8n: {
      name: "n8n",
      nameCap: "n8n",
      detail: "Montas flujos de trabajo, en la nube o en tu propio servidor.",
      owner: "flujo de trabajo",
      steps: [
        { text: "En n8n, crea un flujo de trabajo nuevo." },
        { text: "Añade el disparador **Webhook** y pon su método HTTP en **POST**." },
        { text: "Copia su **Production URL**.", note: "Después activa el flujo de trabajo para que la dirección responda." },
      ],
      listen: "Deja el flujo de trabajo activado para que escuche.",
      fix: "En n8n, comprueba que el flujo de trabajo está activado y que has copiado la **Production URL**.",
    },
    zapier: {
      name: "Zapier",
      nameCap: "Zapier",
      detail: "Montas Zaps que unen tus aplicaciones.",
      owner: "Zap",
      steps: [
        { text: "En Zapier, crea un Zap nuevo." },
        { text: "Como disparador, elige **Webhooks by Zapier** y luego **Catch Hook**." },
        { text: "Haz clic en **Continue** y copia la URL del webhook.", note: "Empieza por `https://hooks.zapier.com`." },
      ],
      listen: "Deja Zapier abierto en **Test trigger**.",
      fix: "En Zapier, comprueba que el Zap está publicado o abre de nuevo la prueba de su disparador.",
    },
    other: {
      name: "tu sistema",
      nameCap: "Tu sistema",
      detail: "Cualquier cosa que pueda recibir datos en una dirección web. Tu desarrollador lo sabrá.",
      owner: "sistema",
      steps: [
        { text: "Pide a tu desarrollador la dirección web donde tu sistema recibe datos." },
        { text: "Tiene que aceptar un POST con JSON y responder con un estado 2xx." },
      ],
      listen: "Tu sistema tiene que estar en marcha y accesible desde internet.",
      fix: "Comprueba que tu sistema está en marcha y responde a un POST en esa dirección.",
    },
  },

  address: {
    title: (name: string | null) => (name ? `Obtén la dirección de tu webhook de ${name}` : "Obtén la dirección de tu webhook"),
    whatIs: "¿Qué es la dirección de un webhook?",
    whatIsBody: (owner: string) =>
      `Un enlace web que pertenece a tu ${owner}. Eccos envía a ese enlace cada mensaje nuevo de WhatsApp, en el momento en que llega.`,
    paste: "Pega aquí la dirección.",
    hint: "El enlace público completo, que empieza por https://",
    failed: "No hemos podido guardar esa dirección. Comprueba que es el enlace completo e inténtalo de nuevo.",
    save: "Guardar y probar",
  },

  key: {
    title: "Crea tu clave de API",
    whatIs: "¿Qué es una clave de API?",
    whatIsBody:
      "Una contraseña para tu software. Con ella, tu programa puede enviar mensajes de WhatsApp a través de Eccos. Guárdala en secreto, como el PIN del banco.",
    nameLabel: "Ponle un nombre para reconocerla más tarde",
    namePlaceholder: "Sistema de reservas",
    nameHint: "Por ejemplo, el nombre del programa que la va a usar.",
    failed: "No hemos podido crear la clave. Inténtalo de nuevo en un momento.",
    create: "Crear clave",
  },

  send: {
    title: "Envía una prueba a tu propio móvil",
    intro: "Tres pasos. Cuando el mensaje llegue a tu móvil, tu configuración estará completa.",
    copyKey: "Copia tu clave ahora.",
    onlyOnce: "Solo la mostramos una vez.",
    phone: "Escribe tu propio número de móvil, con el prefijo del país.",
    example: "Pega este ejemplo en una terminal o pásaselo a tu desarrollador.",
    copyExample: "Copiar ejemplo",
    sampleNote: "Envía el mensaje de ejemplo de Meta, Hello World.",
    notDelivered: (reason: string | null) => `Meta no ha entregado el mensaje${reason ? `: ${reason}` : ""}. Comprueba el número y vuelve a enviarlo.`,
    waiting: "Esperando a que el mensaje llegue a tu móvil",
    failed: "No hemos podido enviar la prueba. Inténtalo de nuevo en un momento.",
    sendHere: "¿Sin terminal? Envíalo desde aquí",
  },

  inbox: {
    title: "Envía un WhatsApp a tu propio número",
    intro: "Escanea el código con otro móvil, el tuyo o el de un compañero. Tu mensaje aparecerá aquí en unos segundos.",
    chatTitle: "Tu mensaje",
    chatPlaceholder: "Tu mensaje aparecerá aquí",
    waitingBold: "Esperando tu mensaje.",
    waitingRest: "Esta página se actualiza sola.",
    skip: "Saltar la prueba y abrir la bandeja de entrada",
    arrivedTitle: "Ha llegado. Ahora respóndelo.",
    arrivedIntro: "Cuando tu respuesta llegue al móvil, tu configuración estará completa.",
    stepArrived: "Mensaje recibido",
    stepAnswer: "Lo respondes",
    stepAnswerNote: "La respuesta está lista a la derecha. Envíala tal cual o escribe la tuya.",
    stepReached: "Tu respuesta llega al móvil",
    notDelivered: (reason: string | null) => `Meta no ha entregado la respuesta${reason ? `: ${reason}` : ""}. Inténtalo otra vez desde la bandeja de entrada.`,
    waitingConfirm: "Esperando a que el móvil confirme que ha recibido tu respuesta.",
    fromInbox: "Responder desde la bandeja de entrada",
    replyLabel: "Tu respuesta",
    sendReply: "Enviar respuesta",
    replyHint: "Puedes cambiar el texto. Es un mensaje real.",
    replyFailed: "No hemos podido enviar la respuesta. Inténtalo de nuevo en un momento.",
  },

  test: {
    notReceived: "Aún no se ha recibido",
    unreachableTitle: "No hemos podido conectar con esa dirección",
    unreachableBody: (owner: string) => `Comprueba que es correcta y que tu ${owner} está activado. Tu mensaje está a salvo en Eccos.`,
    refusedTitle: (name: string) => `Tu mensaje ha llegado, pero ${name} no lo ha aceptado`,
    refusedBody: (nameCap: string, status: number | null, owner: string) =>
      `${nameCap} ha respondido con un error (${status}). Lo más habitual es que la dirección se haya copiado incompleta o que el ${owner} esté desactivado. Tu mensaje está a salvo en Eccos.`,
    noAnswer: "La dirección no ha respondido",
    answered: (nameCap: string, status: number | null) => `${nameCap} ha respondido ${status}`,
    whatToDo: "Qué hacer",
    copyAgain: (name: string | null) => (name ? `Copia de nuevo la dirección en ${name} y pégala aquí.` : "Revisa la dirección con tu desarrollador y pégala aquí."),
    copyAgainNote: "Comprueba que no falte nada al final.",
    changeAddress: "Cambiar la dirección",
    tryAgain: "Reintentar",
    nowTitle: "Ahora envía un WhatsApp a tu número",
    nowIntro: (name: string) => `Escanea el código con otro móvil y pulsa enviar. Aquí verás el momento en que ${name} lo recibe.`,
    live: "En directo",
    saved: "Dirección guardada",
    messageArrived: "Mensaje recibido",
    waitingMessage: "Esperando un mensaje en tu número",
    confirms: (nameCap: string) => `${nameCap} confirma que lo ha recibido`,
    completes: "Con eso se completa tu configuración.",
    arrivedLine: (name: string) => `Mensaje recibido. Esperando a que ${name} responda.`,
    updates: "Esta página se actualiza sola.",
    fallbackChat: "Tu mensaje",
    fallbackText: "Mensaje",
  },

  selfTest: {
    qr: (phone: string) => `Código QR que abre un chat de WhatsApp con ${phone}`,
    point: "Apunta la cámara de cualquier móvil aquí. WhatsApp se abre con el mensaje listo. Pulsa enviar.",
    orType: "O escríbelo tú mismo",
    otherPhone: "Usa un móvil distinto del que tiene este número.",
  },

  chat: { label: "El chat, como lo muestra WhatsApp" },

  proof: {
    delivered: (who: string, time: string) => `Entregado a ${who} a las \`${time}\`.`,
    received: (who: string, time: string) => `Recibido de ${who} a las \`${time}\`.`,
    accepted: (nameCap: string, time: string) => `${nameCap} lo aceptó a las \`${time}\`.`,
  },

  paywall: {
    title: "Funciona. Tu número ya está activo en Eccos.",
    itWorks: "Funciona",
    theProof: "La prueba",
    keepRunning: "Mantenlo en marcha",
    price: (euros: number) => `${euros} € al mes`,
    priceFor: (numbers: number) => (numbers > 1 ? `por tus ${numbers} números, + IVA` : "por este número, + IVA"),
    bullets: ["Eccos nunca cobra por mensaje.", "Cada número adicional suma 3 € al mes.", "Cancela cuando quieras. Tu número sigue siendo tuyo."],
    start: (euros: number) => `Iniciar suscripción · ${euros} €/mes`,
    askAdmin: "Pide a un propietario o admin de este espacio de trabajo que inicie la suscripción.",
    notReady: (count: string) =>
      `¿Aún no estás listo? Tu periodo de configuración termina en ${count}. Después, los envíos se detienen y los mensajes no se reenvían hasta que te suscribas. No se borra nada.`,
  },
};
