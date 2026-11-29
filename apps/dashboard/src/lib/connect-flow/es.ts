import type { SignupErrorCode, SignupErrorCopy } from "../connect-result";
import type { ConnectCopy } from "./en";

type Pair = [done: string, todo: string];

const BUSINESS_SETTINGS = "https://business.facebook.com/settings";
const META_AI_FAQ = "https://faq.whatsapp.com/1326310392254030";

const PAGE_LINKED: SignupErrorCopy = {
  title: "Hay una página de Facebook vinculada a este número",
  body: "En Meta Business Suite, quita la página en Configuración, Cuentas, Páginas, o usa otro número.",
};

const signupErrors: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": {
    title: "Otro porfolio empresarial tiene este número",
    body: "Normalmente es tu proveedor de WhatsApp anterior. Pídele que libere el número y vuelve a empezar.",
  },
  "3441069": {
    title: "Este número está en la app normal de WhatsApp",
    body: "Pásalo a la app WhatsApp Business y elige la opción de la app Business, o usa otro número.",
  },
  "3441070": {
    title: "Este número ya se usa en WhatsApp",
    body: "Si está en la app Business, vuelve a empezar con la opción de la app Business. Si no, usa otro número o elimina antes su cuenta de WhatsApp.",
  },
  "3441072": {
    title: "Este número está en la app WhatsApp Business",
    body: "Vuelve a empezar y elige la opción de la app Business, o usa un número que no esté en la app.",
  },
  "3441090": {
    title: "Otra cuenta de tu porfolio tiene este número",
    body: "Quítalo de esa cuenta de WhatsApp Business en el Administrador de WhatsApp y vuelve a empezar.",
  },
  "3441071": {
    title: "Tu cuenta de Facebook necesita la autenticación en dos pasos",
    body: "El porfolio dueño de este número la exige. Actívala en la configuración de seguridad de Facebook y vuelve a empezar.",
  },
  "3441075": {
    title: "La verificación en dos pasos está activada en este número",
    body: "Es el PIN de WhatsApp del número, no tu acceso a Facebook. Desactívala y vuelve a empezar.",
  },
  "2655145": {
    title: "Meta ha restringido tu cuenta de Facebook",
    body: "Revisa la restricción en el servicio de ayuda para empresas de Meta (Business Support Home), o pide a otra persona de tu negocio que conecte el número.",
  },
  "2655123": PAGE_LINKED,
  "2655082": PAGE_LINKED,
  "3441093": {
    title: "Este número aún se está desconectando",
    body: "Puede tardar desde unos minutos hasta más de un día. Inténtalo más tarde o usa otro número.",
  },
  "2494064": {
    title: "Este número está registrado en otro sitio de WhatsApp",
    body: "Puede estar en la app de WhatsApp o con otro proveedor de la API. Quítalo de allí primero, o usa otro número.",
  },
};

/** The connect flow, in Spanish (Spain, informal). */
export const es: ConnectCopy = {
  lang: "es",
  languageLabel: "Idioma",
  steps: [
    "Prepárate",
    "Tu número",
    "Qué muestra Meta",
    "Conectar",
    "Configurar",
    "Probar",
  ],
  progress: (step: number, total: number) => `Paso ${step} de ${total}`,
  back: "Atrás",
  stepStates: { done: "Hecho: ", now: "Ahora: ", next: "Después: " },
  copyLabels: {
    copy: "Copiar",
    copied: "Copiado",
    failed: "No se pudo copiar",
  },

  founder: {
    stuck: "¿Te has atascado en algún momento?",
    write: "Escribe a Santi",
    who: ", que ha creado Eccos. Te contesta él mismo.",
    stillStuck: "¿Sigues atascado? Escríbeme.",
    sortIt:
      "Soy Santi y he creado Eccos. Cuéntame qué ha pasado y lo resolvemos juntos.",
  },

  ready: {
    title: "Vamos a conectar tu número de WhatsApp",
    lead: "Son unos cinco minutos. No necesitas tarjeta.",
    computerTitle: "Esto va mejor en un ordenador",
    computerBody:
      "Si el número está en este móvil, Meta muestra un código cuadrado que hay que escanear con él. Un móvil no puede escanear su propia pantalla.",
    copyLink: "Copia el enlace para abrirlo allí",
    needsLabel: "Ten a mano estas tres cosas",
    needs: [
      {
        title: "Una cuenta de Facebook",
        body: "Vale la tuya personal. Meta es la dueña de WhatsApp y la usa para saber quién eres. No se publica nada.",
      },
      {
        title: "El móvil con el número, a tu lado",
        body: "Meta te pedirá escanear un código con él, o le enviará un código por SMS o llamada.",
      },
      {
        title: "Un número que no use ningún otro servicio de WhatsApp",
        body: "¿Un chatbot, un CRM o una agencia conectó antes este número? Pídeles primero que lo liberen. Si solo lo usas en tu móvil, no tienes que hacer nada.",
      },
    ],
    ownership: "Tu número y tu cuenta de Meta siguen siendo tuyos.",
    continue: "Los tengo, continuar",
    continueHere: "\u00a0aquí",
  },

  path: {
    title: "¿Dónde usas hoy este número?",
    lead: "Elige la opción que encaje. No podrás cambiarla una vez se abra la ventana de Meta.",
    businessApp: {
      title: "En la app WhatsApp Business de mi móvil",
      detail:
        "Sigues usando la app exactamente como hoy. Eccos funciona a su lado.",
    },
    newNumber: {
      title: "Es un número nuevo, o no está en WhatsApp",
      detail: "Meta lo comprueba con un código por SMS o llamada.",
      warn: "Un número que hoy está en WhatsApp deja de funcionar en la app.",
    },
    notSure: "¿No sabes qué app tienes?",
    check: "Ayúdame a comprobarlo",
  },

  icon: {
    title: "¿Qué icono de WhatsApp tienes en el móvil?",
    lead: "Fíjate en la app que abres para contestar a tus clientes.",
    regular: {
      title: "Un teléfono dentro de un bocadillo",
      name: "La app se llama WhatsApp.",
    },
    business: {
      title: "Una letra B dentro de un bocadillo",
      name: "La app se llama WhatsApp Business.",
    },
    moveTitle: "Entonces pasa primero el número a WhatsApp Business",
    moveBody:
      "Meta solo vincula la app Business. El cambio lleva unos diez minutos y tus chats se vienen contigo.",
    moveSteps: [
      {
        text: "Instala WhatsApp Business desde la tienda de apps de tu móvil.",
      },
      {
        text: "Ábrela y entra con el mismo número.",
        note: "Te ofrece traer tus chats.",
      },
      {
        text: "Úsala como siempre.",
        note: "Meta suele pedir alrededor de una semana de uso normal antes de dejarte conectar.",
      },
    ],
    movedContinue: "Ya lo he pasado, continuar",
    continue: "Continuar",
  },

  brief: {
    title: "Esto es lo que te pedirá Meta",
    lead: "Meta se abre en su propia ventana pequeña. Muestra cuatro pantallas, en este orden. Léelas una vez para que nada te pille por sorpresa.",
    newNumberWarnLead: "¿Este número está hoy en WhatsApp?",
    newNumberWarn:
      "Dejará de funcionar en la app cuando termines. Si quieres conservar la app, vuelve atrás y elige la otra opción.",
    ready: "Listo. Meta se abre en su propia ventana.",
    keepOpen: "Deja esta página abierta.",
    open: "Abrir Meta",
  },

  screens: {
    login: {
      title: "Entra con Facebook",
      body: "Usa tu propia cuenta. Si te pregunta “¿Continuar como…?”, di que sí.",
    },
    business: {
      title: "Elige tu negocio",
      body: "Meta lo llama “porfolio empresarial”. Elige el tuyo de la lista. Si la lista está vacía, crea uno con el nombre de tu negocio.",
    },
    qr: {
      title: "Escanea un código cuadrado con tu móvil",
      body: "Meta envía un mensaje a tu app WhatsApp Business. Ábrelo, toca el botón y apunta con el móvil al código de la pantalla del ordenador.",
      accessCode:
        "Si el código no se escanea, elige “Usar un código de acceso” en la misma pantalla.",
    },
    history: {
      title: "Decide qué hacer con tus chats antiguos",
      body: "Di que sí para ver también tus chats recientes en Eccos. Di que no para empezar desde hoy. Las dos opciones funcionan, y tu móvil lo conserva todo en cualquier caso.",
    },
    details: {
      title: "Escribe tu número y el nombre de tu negocio",
      body: "Escribe el número con su prefijo de país. El nombre es lo que verán tus clientes, así que usa el nombre real de tu negocio.",
    },
    code: {
      title: "Introduce el código que te envía Meta",
      body: "Elige SMS o llamada. Un código de seis cifras llega al móvil en unos segundos. Escríbelo en la ventana de Meta.",
    },
  },

  preflight: {
    question:
      "¿Has usado este número con otra herramienta de WhatsApp o una función de Meta?",
    no: "No",
    yes: "Sí, o no estoy seguro",
    lead: "Meta rechaza un número que siga ligado a cualquiera de estas cosas, y solo muestra una cada vez. Quita ahora las que te afecten, todas de una vez:",
    items: [
      {
        title: "El agente de IA de Meta en la app WhatsApp Business",
        shows: "Meta dice que está conectado a Meta Business Agent (#3441060)",
        how: "En la app: Herramientas, luego Meta Business Agent, luego Ajustes de respuesta, luego Desconectar IA.",
      },
      {
        title: "Una página de Facebook vinculada al número",
        shows: "Meta dice que ya está conectado a una página de Facebook (#2655123)",
        how: "En la app: Ajustes, luego Herramientas para la empresa, luego Facebook e Instagram, luego Quitar WhatsApp. El botón de WhatsApp de la página deja de funcionar. Tus chats se quedan.",
      },
      {
        title:
          "Una copia sin verificar en otra cuenta de WhatsApp, como una app de prueba de un desarrollador",
        shows: "Meta pone el número en gris: “No apto” (#2655122)",
        how: "En Configuración del negocio: Cuentas, luego Cuentas de WhatsApp, luego esa cuenta, luego Cuentas de WhatsApp vinculadas, luego Desvincular. Después, en la ventana de Meta, elige “Añadir un número nuevo” y escríbelo.",
      },
      {
        title:
          "Otro proveedor de WhatsApp, como un chatbot, un CRM o una agencia",
        shows: "Meta dice que está en una cuenta de WhatsApp Business de un porfolio que no gestionas (#3441067)",
        how: "Pídele que libere el número de su cuenta de WhatsApp y espera a que te lo confirme.",
      },
    ],
  },

  live: {
    kicker: "En directo",
    opening: "Abriendo la ventana de Meta",
    open: "La ventana de Meta está abierta",
    lead: "Termina allí. Esta lista se actualiza sola, no tienes que pulsar nada aquí.",
    slowTitle: "¿No ves la ventana de Meta?",
    slowBody:
      "Puede que esté escondida detrás de esta. Busca una segunda ventana del navegador. Si no se ha abierto nada, tu navegador la ha bloqueado, y eso se arregla rápido.",
    showFix: "Enséñame cómo arreglarlo",
    fixLast: "Vuelve a pulsar Abrir Meta, aquí abajo.",
    cancel: "Cancelar y volver",
    reopen: "Abrir Meta de nuevo",
    stuck: "¿Atascado dentro de Meta?",
    stuckItems: {
      qr: {
        title: "El código QR no se escanea",
        body: "Elige “Usar un código de acceso” en la misma pantalla.",
      },
      greyed: {
        title: "Mi número sale en gris o no está en la lista",
        body: "Elige “Añadir un número nuevo” y escríbelo a mano.",
      },
      error: {
        title: "Meta muestra un error",
        body: "Apunta el código (#…) y cierra la ventana de Meta. Esta página te enseña cómo arreglarlo.",
      },
    },
    rows: {
      opened: [
        "La ventana de Meta se abrió",
        "La ventana de Meta se abre",
      ] as Pair,
      finished: [
        "Terminaste las cuatro pantallas de Meta",
        "Terminas las cuatro pantallas de Meta",
      ] as Pair,
      connected: [
        "Meta pasó tu número a Eccos",
        "Meta pasa tu número a Eccos",
      ] as Pair,
      first: ["Tu primer mensaje llegó", "Tu primer mensaje llega"] as Pair,
    },
    screens: {
      "business-app":
        "Entrar, elegir tu negocio, escanear el código, chats antiguos.",
      "new-number": "Entrar, elegir tu negocio, tu número y nombre, el código.",
    },
    waits:
      "No podemos ver dentro de la ventana de Meta, así que este paso te espera.",
    automatic: "Automático. Tarda unos segundos.",
    firstAfter: "Un minuto más. Elige qué quieres hacer y lo probamos juntos.",
    firstBefore: "El último paso. Lo hacemos juntos.",
  },

  connected: {
    kicker: "Conectado",
    title: "Tu número está conectado",
    yourNumber: "Tu número",
    isNow: " ya está en Eccos.",
    nothingChanged: " No ha cambiado nada en tu móvil.",
    stays: "Tu número sigue conectado aunque salgas de esta página.",
    continue: "Continuar",
  },

  popupFix: {
    clickIcon: "Pulsa este icono",
    whatToDo: "Qué hacer",
    icon: "Pulsa el pequeño icono de una ventana con una cruz.",
    iconNote:
      "Está arriba en esta ventana, al final a la derecha de la barra con la dirección web.",
    allow: (host: string) =>
      `Elige “Permitir siempre ventanas emergentes y redirecciones de ${host}” y luego Hecho.`,
    last: "Pulsa el botón verde de abajo.",
    noIcon:
      "Abre el icono del candado a la izquierda de la barra de direcciones, luego Configuración del sitio, y pon Ventanas emergentes y redirecciones en Permitir. Después pulsa el botón verde.",
    thisSite: "este sitio",
  },

  trouble: {
    notConnected: "No conectado",
    notYet: "Aún no conectado",
    notOpened: "Meta no se abrió",
    notFinished: "Sin terminar",
    notHere: "No conectado aquí",
    whatToDo: "Qué hacer",
    otherNumber: "Usar otro número",
    fixedRetry: "Ya lo he arreglado, abrir Meta de nuevo",
    tryAgain: "Intentarlo de nuevo",
    startAgain: "Empezar de nuevo",
    openAgain: "Abrir Meta de nuevo",
    noIconLink: "No veo ese icono",
    somethingElse: "¿Ha pasado otra cosa?",
    oneAtATime: (others: string) =>
      `Meta muestra un bloqueo cada vez. Quita también estos ahora, si te afectan: ${others}.`,
    blockerNames: {
      "meta-ai": "el agente de IA de Meta",
      page: "una página de Facebook vinculada",
      unverified: "una copia sin verificar en otra cuenta de WhatsApp",
      provider: "otro proveedor de WhatsApp",
    },

    provider: {
      title: "Otro proveedor sigue teniendo este número",
      body: "Meta dice que el número ya está conectado a través de otro servicio de WhatsApp. Suele ser un chatbot, un CRM o una agencia que usaste antes. Solo ellos pueden soltarlo.",
      steps: [
        {
          text: "Escribe a ese proveedor y pídele que libere tu número de su cuenta de WhatsApp.",
        },
        {
          text: "Espera a que te lo confirme.",
          note: "Puede tardar un día o dos.",
        },
        {
          text: "Vuelve aquí y abre Meta de nuevo.",
          note: "Aquí no se pierde nada.",
        },
      ],
      copyRelease: "Copiar un mensaje que puedes enviarles",
      release:
        "Hola. Vamos a pasar nuestro número de WhatsApp a otro proveedor. ¿Podéis liberarlo de vuestra cuenta de WhatsApp Business para que podamos conectarlo allí? Meta indica que sigue en vuestro porfolio empresarial (error 3441067). Muchas gracias.",
    },
    regularApp: {
      title: "Este número está en WhatsApp normal, no en WhatsApp Business",
      body: "Meta solo puede vincular la app Business. A tu número no le pasa nada. Solo hay que pasarlo primero, y tus chats se vienen contigo.",
      steps: [
        {
          text: "En tu móvil, instala la app llamada WhatsApp Business.",
          note: "Su icono tiene una letra B.",
        },
        {
          text: "Ábrela y entra con este mismo número.",
          note: "Di que sí cuando te ofrezca traer tus chats.",
        },
        {
          text: "Úsala como siempre durante una semana más o menos.",
          note: "Meta pide algo de uso normal antes de dejar conectar un número.",
        },
        { text: "Vuelve aquí." },
      ],
      retry: "Ya lo he pasado, intentarlo de nuevo",
    },
    pin: {
      title: "Meta ha pedido un PIN de seis cifras",
      body: "Es el PIN de “verificación en dos pasos” de tu número de WhatsApp. Alguien lo puso en el pasado: quizá tú, quizá un servicio que usaste antes. No es el código que Meta envía por SMS.",
      casesLabel: "¿Cuál es tu caso?",
      cases: [
        {
          title: "Sé el PIN",
          body: "Vuelve a empezar y escríbelo cuando Meta lo pida.",
        },
        {
          title: "Lo he olvidado, y el número está en mi móvil",
          body: "Abre WhatsApp Business en el móvil. Ve a Ajustes, luego Cuenta, luego Verificación en dos pasos. Toca Desactivar, o Cambiar PIN. Después vuelve a empezar.",
        },
        {
          title: "Lo configuró otro servicio",
          body: "Pídeles que desactiven la verificación en dos pasos de tu número, o que te den el PIN. Si no contestan, escríbeme aquí abajo.",
        },
      ],
    },
    popup: {
      title: "Tu navegador ha bloqueado la ventana de Meta",
      body: "Los navegadores bloquean las ventanas nuevas para protegerte. Solo tienes que permitirlo una vez para este sitio. No hay nada roto.",
    },
    "meta-ai": {
      title:
        "El agente de IA de Meta está activado en tu app WhatsApp Business",
      body: "Meta no deja que su agente de IA y una conexión como Eccos compartan número, así que tienes que elegir uno. Si desactivas el agente, conservas tus chats y la app.",
      steps: [
        {
          text: "En la app WhatsApp Business, abre Herramientas, luego Meta Business Agent.",
          note: "Está en Herramientas, no en Ajustes.",
        },
        { text: "Abre Ajustes de respuesta (en iPhone, Configuración de respuestas)." },
        {
          text: "Toca Desconectar IA.",
          note: "En iPhone se llama Eliminar tu agente de IA.",
        },
        {
          text: "Confirma con Desconectar y eliminar mi IA.",
          link: { href: META_AI_FAQ, label: "Guía de Meta" },
        },
      ],
    },
    unverified: {
      title: "Tu número está, sin verificar, en otra cuenta de WhatsApp",
      body: "Meta pone el número en gris (“No apto”) porque hay una copia sin terminar en otra cuenta de WhatsApp de tu negocio, normalmente una app de prueba de un desarrollador. Quitar esa copia no hace perder nada.",
      steps: [
        {
          text: "Abre la configuración del negocio de Meta.",
          link: {
            href: BUSINESS_SETTINGS,
            label: "business.facebook.com/settings",
          },
        },
        {
          text: "Ve a Cuentas, luego Cuentas de WhatsApp, y abre la cuenta que tiene la copia sin verificar.",
          note: "No la que lleva el nombre de tu negocio y usas a diario.",
        },
        { text: "Abre la pestaña Cuentas de WhatsApp vinculadas." },
        {
          text: "En la fila de tu número, marcada como no verificada, abre el menú ⋯ y elige Desvincular.",
        },
        {
          text: "Abre Meta de nuevo. Cuando muestre la lista de números, elige “Añadir un número nuevo” y escribe el tuyo a mano.",
        },
      ],
    },
    page: {
      title: "Tu número está vinculado a una página de Facebook",
      body: "Meta no conecta un número que sea el WhatsApp de una página de Facebook. Al desvincularlo, dejan de funcionar el botón de WhatsApp de la página y los anuncios que abren WhatsApp. Tus chats y contactos se quedan.",
      steps: [
        {
          text: "Si el error de Meta muestra un enlace para desvincular tu cuenta, úsalo.",
        },
        {
          text: "Si no, en la app WhatsApp Business: Ajustes, luego Herramientas para la empresa, luego Facebook e Instagram, luego Quitar WhatsApp.",
        },
        { text: "Abre Meta de nuevo." },
      ],
      alternative:
        "¿Quieres igualmente un botón de WhatsApp en la página? Vincula otro número a la página, o pon en ella un enlace wa.me con tu número.",
    },
    pairing: {
      title: "Meta no pudo llegar a la app WhatsApp Business de tu móvil",
      body: "En el paso del código QR, Meta empareja tu móvil con la conexión. Falla cuando la app está cerrada, en reposo o sin actualizar.",
      steps: [
        {
          text: "Actualiza WhatsApp Business desde la tienda de apps de tu móvil.",
        },
        {
          text: "Abre la app y déjala abierta, con la pantalla encendida, hasta que termine la ventana de Meta.",
        },
        {
          text: "Abre Meta de nuevo. Si el código QR no se escanea, elige “Usar un código de acceso” en la misma pantalla.",
          note: "Después sigue los pasos de Meta para introducir el código en la app WhatsApp Business.",
        },
      ],
    },
    retry: {
      title: "No pasa nada, no ha cambiado nada",
      body: "Meta recuerda casi todo lo que escribiste. Ábrelo de nuevo y sigue donde lo dejaste.",
      steps: [
        { text: "¿Facebook no te dejó entrar? En una pestaña nueva, entra primero en facebook.com.", note: "Si Facebook te pide confirmar que eres tú, termina eso allí." },
        { text: "Vuelve a esta pestaña y abre Meta de nuevo." },
      ],
    },
    refused: {
      title: "Meta no usa un número que siga ligado a otra cosa",
      body: "Busca abajo el mensaje que te mostró Meta y quita ese vínculo. Meta solo muestra uno cada vez, así que quita también cualquier otro que te afecte.",
    },
    closedQr: {
      title: "La ventana de Meta se cerró en el paso del código QR",
      body: "No ha cambiado nada. Si el código no se escaneó, la misma pantalla tiene otra forma de entrar.",
      steps: [
        {
          text: "Abre Meta de nuevo y avanza hasta la pantalla del código QR.",
        },
        {
          text: "Elige “Usar un código de acceso”.",
          note: "Después sigue los pasos de Meta para introducir el código en la app WhatsApp Business.",
        },
        {
          text: "¿El número está en el móvil en el que estás leyendo esto?",
          note: "Hazlo mejor desde un ordenador. Un móvil no puede escanear su propia pantalla.",
        },
      ],
      activity:
        "¿Meta dijo que al número le falta actividad? Úsalo en la app WhatsApp Business durante una semana más o menos y vuelve a intentarlo.",
    },
    picker: {
      title: "¿Qué mensaje te mostró Meta?",
      body: "La ventana de Meta se cerró antes del final. No ha cambiado nada, tu número funciona como antes. Elige lo que viste y te enseñamos cómo arreglarlo.",
      label: "¿Qué viste?",
      options: {
        retry: "La cerré, o no pude entrar en Facebook",
        refused: "Meta dijo que mi número no se puede usar",
        pairing: "Falló el código QR o el emparejamiento con mi móvil",
        other: "Otra cosa",
      },
    },
    failTitle: "La conexión no terminó",
    workspaceTitle: "Este número ya está en tu otro espacio de trabajo",
  },

  signupErrors,
  unknownSignupError: "Meta no conectó el número",
  unknownSignupBody:
    "La ventana de Meta se cerró antes de conectar un número. No ha cambiado nada. Vuelve a empezar cuando quieras.",

  write: {
    title: "Escríbeme y lo arreglamos juntos",
    lead: "Soy Santi. He creado Eccos y leo cada mensaje yo mismo. No necesitas las palabras exactas. Cuéntame qué viste.",
    label: "¿Qué ha pasado?",
    technicalLead: "Añadimos la parte técnica por ti.",
    technicalRest: "Santi verá esto junto a tu mensaje:",
    opens: "Tu app de correo se abre con todo listo.",
    send: "Enviar a Santi",
  },
};
