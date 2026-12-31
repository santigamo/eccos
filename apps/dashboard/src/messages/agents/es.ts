import type { AgentsCopy } from "./en";

export const es: AgentsCopy = {
  consent: {
    tab: "Conectar un agente · Eccos",
    title: "Conectar un agente",
    intro: "Un agente pide actuar en tu nombre en un espacio de trabajo. Nunca podrá hacer más de lo que tu rol allí permite.",
    agent: "Agente",
    returnsTo: "Vuelve a",
    workspace: "Espacio de trabajo",
    nameNote: "El nombre del agente lo eligió quien lo configuró. Permítelo solo si reconoces la dirección a la que vuelve.",
    mayLabel: "Podrá",
    offline: "Seguirá conectado hasta que lo revoques en Ajustes → Agentes conectados.",
    allow: "Permitir",
    deny: "Denegar",
    expired: "Esta solicitud ha caducado o ya se respondió. Vuelve a tu agente y conéctalo de nuevo.",
    nothing: "Nada que aprobar",
    chooseFirst: {
      title: "Elige antes un espacio de trabajo",
      body: "El agente trabaja en un solo espacio de trabajo. Elígelo y vuelve a este paso.",
      action: "Elegir espacio de trabajo",
    },
    scopes: {
      "eccos:view": {
        title: "Ver el espacio de trabajo",
        detail: "Estado, números, plantillas y registros. El contenido de los mensajes y los números que lea pueden llegar al proveedor del modelo del agente.",
      },
      "eccos:operate": {
        title: "Operar las entregas",
        detail: "Reintentar entregas, cancelar difusiones y envíos programados, y leer la configuración del webhook.",
      },
      "eccos:send": {
        title: "Enviar mensajes",
        detail: "Plantillas de prueba, texto, difusiones y envíos programados. Son mensajes reales a personas reales, y Meta los cobra.",
      },
      "eccos:configure": {
        title: "Configurar el espacio de trabajo",
        detail: "Plantillas, volver a suscribir un número a los webhooks de Meta, revisar un número y los ajustes del teléfono.",
      },
      "eccos:administer": {
        title: "Administrar el espacio de trabajo",
        detail: "El enlace de conexión, las claves de API (se entregan con un enlace de un solo uso y el agente nunca las ve), el estado de la facturación y liberar los eventos retenidos mientras el reenvío estaba en pausa. La suscripción y el pago se hacen en la consola.",
      },
    },
  },

  workspace: {
    tab: "Elige un espacio de trabajo · Eccos",
    title: "Elige un espacio de trabajo",
    intro: "El agente trabajará solo en el espacio de trabajo que elijas. Para usar otro, conéctalo de nuevo.",
    yours: "Tus espacios de trabajo",
    retry: "No se ha podido elegir ese espacio de trabajo. Inténtalo de nuevo.",
  },

  approve: {
    tab: "Aprobar acciones sensibles · Eccos",
    title: "Aprobar acciones sensibles",
    asked: (agent, tool, workspace) => `${agent} ha pedido ejecutar ${tool} en ${workspace}.`,
    once: "Solo esta acción: el agente puede ejecutarla una vez, tal como aparece aquí, en los próximos 10 minutos.",
    scope:
      "Todo durante 24 horas: el agente puede crear y revocar claves de API, crear el enlace de conexión e iniciar una sesión de conexión, y volver a suscribir los webhooks sin preguntar otra vez. Puedes terminarlo antes en Ajustes.",
    stepUp: "Lo confirmarás con el código de tu app de autenticación.",
    submitOnce: "Aprobar solo esta acción",
    submit: "Aprobar todo durante 24 horas",
    pending: "Aprobando…",
    done: {
      title: "Aprobado",
      once: (until) => `El agente puede ejecutar esta acción una vez, hasta el ${until}. Vuelve a él y pídele que lo intente de nuevo.`,
      body: (until) => `El agente puede usar acciones sensibles hasta el ${until}. Vuelve a él y pídele que lo intente de nuevo.`,
    },
    gone: { title: "Nada que aprobar", body: "Esta solicitud ha caducado, ya se respondió o es de otra cuenta. Pide al agente que lo intente de nuevo." },
    forbidden: "Solo un propietario o admin del espacio de trabajo puede aprobarlo.",
    failed: "No se ha podido aprobar. Inténtalo de nuevo.",
  },

  claim: {
    tab: "Recoger un secreto · Eccos",
    title: "Recoger un secreto",
    intro: "Un agente lo ha creado para ti. Se puede mostrar una sola vez, aquí, y nunca más.",
    reveal: "Mostrar",
    pending: "Mostrando…",
    value: "Tu secreto",
    storeNow: "Guárdalo ahora. No se volverá a mostrar.",
    copy: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },
    noToken: "Este enlace está incompleto. Abre el enlace completo que te dio el agente.",
    gone: "Este secreto ya se recogió o ha caducado. Si no lo recogiste tú, revócalo en la consola y pide uno nuevo al agente.",
    cancelled: "Un secreto más reciente ha sustituido a este. Pide al agente el último enlace.",
    writeFailed: "No ha cambiado nada: el secreto anterior sigue en vigor. Pide al agente un enlace nuevo.",
    tooMany: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
    failed: "No se ha podido mostrar el secreto. Inténtalo de nuevo.",
  },

  connected: {
    title: "Agentes conectados",
    description: "Los agentes que conectaste a este espacio de trabajo. Cada uno actúa en tu nombre, dentro de los permisos que le diste.",
    howTo: "Para conectar uno, como Claude o ChatGPT, añádele la URL del servidor MCP.",
    guide: "Cómo conectar un agente",
    server: "Servidor MCP",
    copy: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },
    empty: "No has conectado ningún agente a este espacio de trabajo.",
    connectedOn: (date) => `Conectado el ${date}`,
    elevatedUntil: (until) => `Acciones sensibles permitidas hasta el ${until}`,
    end: "Terminar acciones sensibles",
    revoke: "Revocar",
    revokeDialog: {
      title: "¿Revocar este agente?",
      body: "Su próxima petición se rechaza y ya no podrá renovar su acceso. Para volver a usarlo, conéctalo de nuevo.",
      cancel: "Cancelar",
      confirm: "Revocar",
      revoking: "Revocando…",
    },
    failed: "No se ha podido cambiar este agente. Inténtalo de nuevo.",
  },
};
