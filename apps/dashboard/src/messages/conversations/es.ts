import { formatDate, plural } from "../../i18n/format";
import type { ConversationsCopy } from "./en";

export const es: ConversationsCopy = {
  page: {
    title: "Conversaciones",
    kicker: "Bandeja de entrada",
    searchLabel: "Buscar conversaciones",
    searchPlaceholder: "Buscar por nombre o número",
    searchFailed: "No se cargó la búsqueda. Inténtalo de nuevo.",
    refreshFailed: (reason: string) => `No se pudo actualizar (${reason}). Se muestra lo que se había cargado antes.`,
    noneOpenLabel: "NINGUNA CONVERSACIÓN ABIERTA",
    noneOpen: "Elige una conversación para leer sus mensajes.",
    markUnreadFailed: "No se pudo marcar la conversación como no leída.",
  },

  list: {
    aria: "Conversaciones",
    skip: "Saltar a la conversación abierta",
    loadingOlder: "Cargando conversaciones anteriores",
    loading: "Cargando…",
    noMatchesLabel: "SIN RESULTADOS",
    noMatches: (query: string) => `Ninguna conversación coincide con "${query}".`,
    emptyLabel: "AÚN NO HAY CONVERSACIONES",
    empty: "Aquí aparecerán los clientes que escriban a este número y las respuestas que les envíes.",
    olderFailed: "No se cargaron las conversaciones anteriores.",
    tryAgain: "Reintentar",
    unread: (count: number) => ` ${plural("es", count, { one: "mensaje sin leer", other: "mensajes sin leer" })}`,
    markedUnread: "Marcada como no leída",
    messages: (count: number) => ` ${plural("es", count, { one: "mensaje", other: "mensajes" })}`,
  },

  thread: {
    aria: (title: string) => `Conversación con ${title}`,
    back: "← Conversaciones",
    markUnread: "Marcar como no leída",
    noMessagesLabel: "SIN MENSAJES",
    noMessages: "No hay nada de esta conversación en el historial conservado.",
    loadOlder: "← Cargar anteriores",
    loadFailed: "No se cargaron los mensajes. Inténtalo de nuevo.",
    messages: "Mensajes",
    newConversation: "Nueva conversación",
    edited: "Editado",
    imported: "Historial importado",
    reactions: "Reacciones",
    openTemplates: "Abrir Plantillas",
  },

  types: {
    image: "Foto",
    sticker: "Sticker",
    audio: "Mensaje de audio",
    video: "Vídeo",
    document: "Documento",
    location: "Ubicación",
    contacts: "Contacto",
    reaction: "Reacción",
    edit: "Mensaje editado",
    revoke: "Mensaje eliminado",
    unsupported: "Mensaje no compatible",
    media_placeholder: "Archivo no disponible",
    template: "Plantilla",
  },
  senders: {
    customer: "Cliente",
    you: "Tú",
    viaEccos: "Enviado con Eccos",
    fromApp: "Enviado desde la app de WhatsApp Business",
  },
  youPrefix: (body: string) => `Tú: ${body}`,
  originalNotLoaded: "El mensaje original no está cargado",
  templateNamed: (name: string) => `Plantilla: ${name}`,
  unnamedContact: "Contacto sin nombre",

  dates: {
    today: "Hoy",
    yesterday: "Ayer",
    day: (at: number) => formatDate("es", at, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
  },
  relative: {
    now: "ahora mismo",
    minutes: (n: number) => `hace ${n} min`,
    hours: (n: number) => `hace ${n} h`,
    days: (n: number) => `hace ${n} d`,
  },
  window: {
    closed: "Ventana cerrada: solo plantillas",
    open: (remaining: string) => `Ventana abierta, quedan ${remaining}`,
    hours: (n: number) => `${n} h`,
    minutes: (n: number) => `${n} min`,
  },

  body: {
    deleted: "Mensaje eliminado",
    documentFallback: "Documento",
    documentMayBeGone: "Puede no estar disponible: aún no se ha descargado o ha caducado.",
    location: "Ubicación",
    openInMaps: "Abrir en el mapa",
    reacted: (emoji: string) => `Ha reaccionado con ${emoji} a un mensaje`,
    removedReaction: "Ha quitado una reacción",
    editedMessage: "Mensaje editado",
    unsupported: "Mensaje no compatible",
    errorCode: (code: string) => `Código de error ${code}`,
    template: "Plantilla",
    filledNone: "Este envío no rellenó ningún parámetro.",
    cannotRead: "La consola no puede leer lo que llevaba este mensaje de plantilla.",
    audio: "Mensaje de audio",
    video: "Mensaje de vídeo",
    sticker: "Sticker",
    openImage: "Abrir imagen",
    attachment: "Adjunto de esta conversación",
    mediaUnavailable: "Archivo no disponible",
    mediaWhy: "Aún no se ha descargado o ha caducado.",
    download: "Descargar",
  },

  actions: {
    reply: "Responder",
    react: "Reaccionar",
    reactWith: (emoji: string) => `Reaccionar con ${emoji}`,
  },

  composer: {
    cancelReply: "Cancelar respuesta",
    reply: "Respuesta",
    placeholder: "Escribe una respuesta",
    send: "Enviar",
    sending: "Enviando…",
    templateOnly:
      "El texto libre necesita un mensaje del cliente en las últimas 24 horas. Envía una plantilla aprobada para llegar a él.",
    sendTemplate: "Enviar una plantilla",
  },

  sendTemplate: {
    title: "Enviar una plantilla",
    empty: "Solo una plantilla aprobada puede llegar a un cliente fuera de la ventana. Las plantillas aprobadas aparecen aquí.",
    send: "Enviar",
  },

  newConversation: {
    button: "Nueva conversación",
    description: "WhatsApp solo deja que una empresa inicie una conversación con una plantilla aprobada.",
  },
};
