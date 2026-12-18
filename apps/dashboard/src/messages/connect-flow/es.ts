import type { SignupErrorCode, SignupErrorCopy } from "../../lib/connect-result";
import type { ConnectCopy } from "./en";

const signupErrors: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": { title: "Otro portfolio comercial tiene este número", body: "Pide a tu proveedor de WhatsApp anterior que lo libere y vuelve a empezar." },
  "3441069": { title: "Este número está en la app normal de WhatsApp", body: "Pásalo a la app WhatsApp Business o usa otro número." },
  "3441070": { title: "Este número ya se usa en WhatsApp", body: "Vuelve a empezar con la opción de la app Business o usa otro número." },
  "3441072": { title: "Este número está en la app WhatsApp Business", body: "Vuelve a empezar con la opción de la app Business o usa otro número." },
  "3441090": { title: "Otra cuenta de tu portfolio tiene este número", body: "Quítalo de esa cuenta en el Administrador de WhatsApp y vuelve a empezar." },
  "3441071": { title: "Tu cuenta de Facebook necesita la autenticación en dos pasos", body: "Actívala en la configuración de seguridad de Facebook y vuelve a empezar." },
  "3441075": { title: "La verificación en dos pasos está activada en este número", body: "Desactiva el PIN de WhatsApp del número y vuelve a empezar." },
  "2655145": { title: "Meta ha restringido tu cuenta de Facebook", body: "Revísalo en el servicio de ayuda para empresas de Meta o pide a un compañero que conecte el número." },
  "2655123": { title: "Hay una página de Facebook vinculada a este número", body: "Desvincula la página del número o usa otro número." },
  "2655082": { title: "Hay una página de Facebook vinculada a este número", body: "Desvincula la página del número o usa otro número." },
  "3441093": { title: "Este número aún se está desconectando", body: "Inténtalo más tarde, porque puede tardar más de un día." },
  "2494064": { title: "Este número está registrado en otro sitio de WhatsApp", body: "Quítalo de la otra app o proveedor, o usa otro número." },
};

/** The connect flow, in Spanish (Spain, informal). */
export const es: ConnectCopy = {
  lang: "es",
  languageLabel: "Idioma",
  steps: ["Empezar", "Meta", "Configurar", "Probar"],
  progress: (step: number, total: number) => `Paso ${step} de ${total}`,
  back: "Atrás",
  /** What a screen reader hears for a live step's state, which is only drawn. */
  stepper: { done: "Hecho: ", now: "Ahora: ", next: "Después: " },
  copyLabels: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },
  founder: { stuck: "¿Atascado?", write: "Escribe a Santi" },

  start: {
    title: "Conecta tu WhatsApp",
    line: "Cinco minutos, y tu número sigue siendo tuyo.",
    needs: [{ label: "Tu Facebook" }, { label: "El móvil a mano" }],
    where: { label: "¿Dónde está tu número?" },
    businessApp: { label: "En WhatsApp Business", line: "La app sigue igual." },
    newNumber: {
      label: "Es un número nuevo",
      line: "Meta envía un código por SMS.",
      warn: "Si está en WhatsApp, la app dejará de funcionar.",
    },
    regular: { action: "Tengo el WhatsApp normal" },
    open: { action: "Abrir Meta" },
    ready: { line: "Listo. Pulsa otra vez para abrir Meta." },
    computer: { label: "Mejor en un ordenador", action: "Copiar enlace" },
    check: {
      label: "Antes de abrir Meta",
      line: "Meta avisa de un problema en cada intento. Revisa los cinco antes.",
      answers: { yes: "Sí", no: "No", unsure: "No lo sé" },
      how: { action: "¿Cómo lo compruebo?" },
      release: { action: "Pedir que lo liberen" },
      items: {
        admin: {
          line: "Mi Facebook es admin del portfolio comercial",
          detail: "En Configuración del negocio, en Personas, tu acceso debe ser “Acceso total”. ¿Aún no tienes portfolio? Meta te deja crear uno.",
        },
        app: { line: "WhatsApp Business está actualizado", detail: "Actualízalo desde App Store o Google Play." },
        "meta-ai": { line: "Meta Business Agent está desactivado en la app" },
        page: { line: "El número no está vinculado a una página de Facebook" },
        provider: {
          line: "El número no está con otro proveedor",
          detail: "¿Estuvo alguna vez conectado a un chatbot, un CRM, una agencia u otro proveedor de la API de WhatsApp? Entonces probablemente sigue allí.",
        },
      },
    },
  },

  /** Shown before Meta opens when the workspace cannot add a number; reconnecting one it has stays open. */
  subscription: {
    title: "Los números nuevos necesitan suscripción",
    line: "Un número ya en este espacio de trabajo se puede reconectar.",
  },

  live: {
    kicker: { label: "En directo" },
    title: "Sigue en la ventana de Meta",
    line: "Esta página se actualiza sola.",
    screens: {
      login: { label: "Entra con Facebook" },
      business: { label: "Elige tu negocio" },
      qr: { label: "Escanea el QR" },
      chats: { label: "Elige tus chats" },
      number: { label: "Escribe tu número" },
      code: { label: "Pon el código" },
    },
    tips: {
      qr: { label: "¿No escanea?", path: ["Usar un código de acceso"] },
      greyed: { label: "¿Número en gris?", path: ["Añadir un número nuevo"] },
    },
    slow: { line: "¿No ves la ventana? Mira detrás de esta." },
    cancel: { action: "Cancelar" },
    reopen: { action: "Abrir Meta de nuevo" },
  },

  connected: {
    title: "Tu número está conectado",
    yourNumber: { label: "Tu número" },
    continue: { action: "Continuar" },
    suspect: { line: "Meta rechazó importar el historial. Envía una prueba antes de usarlo." },
    selfTest: {
      title: "Mándame un WhatsApp de prueba",
      line: "Llega a tu móvil personal y demuestra que tu número funciona.",
      phone: { label: "Tu móvil personal", sample: "+34 600 111 222" },
      send: { action: "Enviar la prueba" },
      sending: { label: "Enviando" },
      sent: { line: "Enviado. Esperando a que llegue a tu móvil." },
      stalled: { line: "Meta aún no lo ha confirmado. Revisa el número y reenvíalo." },
      delivered: { line: "Entregado. Tu número funciona." },
      invalid: { line: "Escríbelo con su prefijo, empezando por +." },
      business: { line: "Ese es el número que acabas de conectar. Usa tu móvil personal." },
      noSample: { line: "Meta no ha creado su mensaje de ejemplo. Continúa para otra prueba." },
      failed: { line: "No hemos podido enviar la prueba. Vuelve a intentarlo en un momento." },
      undelivered: (reason: string | null) => `Meta no lo entregó${reason ? `: ${reason}` : ""}. Revisa el número y vuelve a probar.`,
    },
  },

  stuck: {
    title: "¿Dónde te atascaste?",
    line: "No ha cambiado nada en tu número.",
    tiles: {
      login: { label: "Entrar en Facebook" },
      qr: { label: "El código QR" },
      refused: { label: "Meta rechazó mi número" },
    },
    reopen: { action: "Abrir Meta de nuevo" },
    otherNumber: { action: "Usar otro número" },
    other: { action: "Otra cosa" },
    stillOpen: { line: "¿Sigues en la ventana de Meta o ya has terminado?", action: "Ver qué hacer" },
  },

  lost: {
    title: "Eccos ha perdido la ventana de Meta",
    line: "Puede que siga abierta. Si es así, puedes terminar allí.",
    label: "¿Has terminado en Meta?",
    finished: { action: "Sí, he terminado" },
    reopen: { action: "No, reabrir Meta" },
    told: {
      title: "Tu número aún no está conectado",
      line: "Lo que hiciste en Meta no llegó a Eccos.",
      detail: "Prueba a repetir la conexión en otro navegador.",
      copy: { action: "Copiar dirección" },
      back: { action: "Volver, no he terminado" },
      again: "Si vuelve a pasar,",
      write: { action: "escríbenos" },
    },
  },

  said: {
    title: "¿Qué decía Meta?",
    line: "Toca el que viste.",
    tiles: {
      "meta-ai": { label: "Meta Business Agent" },
      page: { label: "Página de Facebook" },
      provider: { label: "Otro portfolio comercial" },
      unverified: { label: "Número en gris / No apto" },
    },
  },

  fix: {
    done: { action: "Hecho, abrir Meta" },
    reopen: { action: "Abrir Meta de nuevo" },
    otherNumber: { action: "Usar otro número" },
    seeAlso: { label: "Mira también:" },
    stepByStep: { label: "Ver paso a paso" },
    platforms: { android: "Android", iphone: "iPhone" },
    places: {
      app: { label: "En la app WhatsApp Business" },
      computer: { label: "En el ordenador" },
      meta: { label: "En la ventana de Meta" },
    },
    openSettings: { action: "Abrir Configuración del negocio" },
    openFacebook: { action: "Abrir facebook.com" },
    copyRelease: { action: "Copiar un mensaje" },
    release:
      "Hola. Vamos a pasar nuestro número de WhatsApp a otro proveedor. ¿Podéis liberarlo de vuestra cuenta de WhatsApp Business para que podamos conectarlo allí? Meta indica que sigue en vuestro portfolio comercial (error 3441067). Muchas gracias.",
    failTitle: "La conexión no terminó",
    workspaceTitle: "Este número está en tu otro espacio",
  },

  cards: {
    "meta-ai": {
      title: "Desconecta la IA de Meta",
      line: "Tus chats y la app se quedan.",
      where: "app",
      path: ["Herramientas", "Meta Business Agent", "Ajustes de respuesta", "Desconectar IA"],
      iphone: ["Herramientas", "Meta Business Agent", "Configuración de respuestas", "Eliminar tu agente de IA"],
      detail: "Está en Herramientas, no en Ajustes. Confirma con “Desconectar y eliminar mi IA”. Guía de Meta: faq.whatsapp.com/1326310392254030.",
    },
    page: {
      title: "Desvincula la página de Facebook",
      line: "El botón de WhatsApp de la página dejará de funcionar.",
      where: "app",
      path: ["Ajustes", "Herramientas para la empresa", "Facebook e Instagram", "Quitar WhatsApp"],
      detail: "Si el error de Meta trae un enlace para desvincular, úsalo. ¿Quieres WhatsApp en la página igualmente? Vincula otro número o pon un enlace wa.me.",
    },
    provider: {
      title: "Otro proveedor tiene tu número",
      line: "Pídele que lo libere; tarda uno o dos días.",
    },
    unverified: {
      title: "Desvincula la copia sin verificar",
      line: "Después escribe tu número a mano en Meta.",
      where: "computer",
      // Meta shows this tab in English in every language (checked in its UI, 2026-11-30).
      path: ["Cuentas de WhatsApp", "Tu cuenta de prueba", "Linked WhatsApp accounts", "Desvincular"],
      detail: "Hay una copia sin terminar en otra cuenta de WhatsApp de tu negocio, a menudo una app de prueba. Luego, cuando Meta liste los números, elige “Añadir un número nuevo”.",
    },
    qr: {
      title: "Usa un código en vez del QR",
      line: "Deja WhatsApp Business abierta en el móvil.",
      where: "meta",
      path: ["Usar un código de acceso"],
      detail: "¿El número está en el móvil en el que lees esto? Hazlo desde un ordenador. ¿Meta dijo que al número le falta actividad? Usa la app una semana antes.",
    },
    login: {
      title: "Entra antes en Facebook",
      line: "Después vuelve y abre Meta de nuevo.",
    },
    pin: {
      title: "Meta pide el PIN de seis cifras",
      line: "Es la verificación en dos pasos, no el SMS.",
      where: "app",
      path: ["Ajustes", "Cuenta", "Verificación en dos pasos", "Desactivar"],
      detail: "¿Lo puso otro servicio? Pídele que la desactive o que te dé el PIN.",
    },
    "regular-app": {
      title: "Pásate antes a WhatsApp Business",
      line: "Tus chats se vienen contigo.",
      detail: "Instala WhatsApp Business, entra con el mismo número y trae tus chats. Meta suele pedir una semana de uso normal antes de conectar.",
    },
    "portfolio-limit": {
      title: "Elige el portfolio comercial que ya tienes",
      line: "Meta no te deja crear otro.",
      where: "meta",
      detail: "Meta limita cuántos portfolios puede crear una persona. Cuando Meta pida el portfolio comercial, elige uno que ya exista. ¿No te sirve ninguno? Borra uno sin uso en Configuración del negocio; el borrado tarda 24 horas en ser definitivo.",
    },
    popup: {
      title: "Tu navegador bloqueó a Meta",
      line: "Permite las ventanas emergentes de este sitio, una vez.",
      path: ["Icono de ventana bloqueada", "Permitir siempre", "Hecho"],
      detail: "¿No ves el icono a la derecha de la dirección? Abre el candado de la izquierda, luego Configuración del sitio, y pon Ventanas emergentes en Permitir.",
    },
  },

  signupErrors,
  unknownSignupError: { title: "Meta no conectó el número", line: "Abre Meta de nuevo o escríbenos." },

  write: {
    title: "Escríbeme y lo arreglamos",
    line: "Soy Santi y leo cada mensaje yo mismo.",
    field: { label: "¿Qué ha pasado?" },
    technical: { label: "Santi también ve:" },
    send: { action: "Enviar a Santi" },
  },
};
