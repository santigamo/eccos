import type { ApiKeysCopy } from "./en";

export const es: ApiKeysCopy = {
  page: { title: "Claves de API", kicker: "Integración" },

  adminOnly: {
    title: "Solo propietarios o admins",
    detail: "Un propietario o admin de este espacio de trabajo crea y revoca sus claves de API. Pídele una a uno de ellos.",
  },

  keys: {
    title: "Claves",
    description: "Las claves permiten que tu servidor envíe mensajes y exporte datos a través de la API de Eccos en nombre de este espacio de trabajo.",
    label: "Etiqueta",
    placeholder: "p. ej. servidor de producción",
    create: "Crear clave",
    creating: "Creando…",
  },

  send: {
    title: "Enviar un mensaje",
    description:
      "Tu servidor envía con una clave en la cabecera Authorization. El ejemplo usa la cuenta de WhatsApp de este espacio de trabajo, y una clave nueva en cuanto crees una.",
    guide: "Leer la guía de la API",
  },

  issued: {
    title: "Clave nueva",
    warning:
      "Cópiala ahora. No volverás a ver esta clave: Eccos solo guarda su hash. El ejemplo de envío de abajo la lleva hasta que pulses Hecho.",
    done: "Hecho",
  },

  table: {
    empty: "Aún no hay claves",
    emptyBody: "Las claves que crees aparecen aquí. Tu servidor necesita una para enviar a través de la API; Conversaciones en esta consola funciona sin ella.",
    key: "Clave",
    created: "Creada",
    actions: "Acciones",
    unlabelled: "Sin etiqueta",
    revoke: "Revocar",
    revoked: "Revocada",
  },

  revoke: {
    title: "¿Revocar esta clave?",
    body: "Las peticiones que la usen se rechazarán a partir de ahora. No se puede deshacer.",
    alreadyRevoked: "Esta clave ya está revocada. Recarga la página para ver su estado.",
    cancel: "Cancelar",
    confirm: "Revocar clave",
    revoking: "Revocando…",
  },

  copy: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },
};
