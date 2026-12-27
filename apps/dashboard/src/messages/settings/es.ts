import { plural } from "../../i18n/format";
import type { SettingsCopy } from "./en";

export const es: SettingsCopy = {
  page: { title: "Ajustes", kicker: "Configuración" },

  adminOnly: {
    title: "Lo gestiona un propietario o admin",
    detail: (billing: boolean) =>
      `Un propietario o admin de este espacio de trabajo gestiona ${billing ? "la facturación y el historial de conversaciones" : "el historial de conversaciones"}.`,
  },

  workspace: {
    title: "Espacio de trabajo",
    description: "Tus números, claves y registros pertenecen a este espacio de trabajo. Soporte te pedirá su ID de cuenta.",
    name: "Nombre",
    rename: "Renombrar",
    save: "Guardar",
    saving: "Guardando…",
    cancel: "Cancelar",
    accountId: "ID de cuenta",
    yourRole: "Tu rol",
    renameRetry: "No se pudo cambiar el nombre del espacio de trabajo ahora mismo. Inténtalo de nuevo.",
    copy: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },
  },

  retention: {
    title: "Historial de conversaciones",
    description:
      "Cuánto tiempo guarda Eccos las conversaciones y los contactos. El búfer breve que se usa para reenviar es aparte y no se ve afectado.",
    label: "Conservar conversaciones",
    forever: "Conservar para siempre",
    afterDays: (days: number) => `Borrar tras ${plural("es", days, { one: `${days} día`, other: `${days} días` })}`,
    afterYears: (years: number) => `Borrar tras ${plural("es", years, { one: `${years} año`, other: `${years} años` })}`,
    olderDeleted: "Las conversaciones y los contactos más antiguos se borran en todos los números de este espacio de trabajo.",
    save: "Guardar",
    saving: "Guardando…",
    inactive: "Este ajuste no tiene efecto mientras el espacio de trabajo está en solo reenvío: no hay conversaciones que conservar.",
  },

  storage: {
    title: "Almacenamiento de mensajes",
    description: "Si Eccos guarda tus conversaciones o solo reenvía los mensajes a tu webhook.",
    mode: "Modo",
    modes: { full: "Guarda las conversaciones", relay: "Solo reenvío" },
    detail: {
      full: "Las conversaciones, los contactos y los archivos se guardan en Eccos.",
      relay:
        "Los mensajes se reenvían a tu webhook y Eccos no guarda conversaciones, contactos ni archivos. Sí guarda el ID, el tipo, el estado, las horas y los códigos de error de cada mensaje.",
    },
    purging: "Borrado en curso: Eccos está borrando lo que guardaba antes. Esta página se actualiza cuando termine.",
    purgeBackground: "Eccos sigue borrando lo que guardaba antes. Puede tardar un rato, pero continúa en segundo plano: no hace falta que te quedes en esta página.",
    purgeUnread: "No se ha podido comprobar si el borrado ha terminado. Si aún no ha terminado, sigue en segundo plano.",
    checkAgain: "Volver a comprobar",
    purged: "Lo que Eccos guardaba antes está borrado.",
    ownerOnly: "Solo un propietario de este espacio de trabajo puede cambiarlo.",
    turnOn: "Activar solo reenvío",
    turnOff: "Volver a guardar conversaciones",
    unreadable: "No se ha podido leer el modo de almacenamiento.",
    retry: "Reintentar",
    cancel: "Cancelar",
    failed: "No se ha podido confirmar el cambio. Inténtalo de nuevo.",
    on: {
      title: "¿Activar solo reenvío?",
      deleted: "Las conversaciones, los contactos, las fotos, las notas de voz y los archivos guardados en Eccos se borran para siempre.",
      stops: (scheduled: number, running: number) =>
        `${plural("es", scheduled, { one: `Se cancela ${scheduled} envío programado pendiente`, other: `Se cancelan ${scheduled} envíos programados pendientes` })} y ${plural("es", running, { one: `se detiene ${running} difusión en curso`, other: `se detienen ${running} difusiones en curso` })}.`,
      meanwhile: "Mientras esté activo, en Eccos no hay conversaciones, envíos programados ni difusiones.",
      still: "Los mensajes siguen llegando a tu webhook y puedes seguir enviando.",
      stillSends: "Puedes seguir enviando.",
      reconnect: "Tus números no tienen que volver a conectarse.",
      noWebhook:
        "No todos los números tienen webhook. Los mensajes a uno que no lo tenga no se guardarían en ningún sitio: los no entregados se descartan unas 72 horas después de llegar.",
      checking: "Comprobando qué se detendría…",
      checkFailed: "No se ha podido comprobar qué se detendría.",
      confirm: "Borrar y activar",
      saving: "Activando…",
    },
    off: {
      title: "¿Volver a guardar conversaciones?",
      stores: "Eccos vuelve a guardar conversaciones desde este momento.",
      gone: "Nada de lo borrado vuelve, tampoco el historial importado de la app WhatsApp Business.",
      confirm: "Guardar conversaciones",
      saving: "Desactivando…",
    },
  },

  relay: {
    label: "SOLO REENVÍO",
    link: "Cambiarlo en Ajustes",
    screens: {
      conversations: "Este espacio de trabajo no guarda el contenido de los mensajes, así que aquí no hay conversaciones ni contactos.",
      events: "Este espacio de trabajo no guarda el contenido de los mensajes, así que los eventos muestran su tipo, horas, ID y códigos de error.",
      messages: "Este espacio de trabajo no guarda el contenido de los mensajes, así que los mensajes muestran su estado, horas, ID y códigos de error.",
      deliveries:
        "Este espacio de trabajo no guarda el contenido de los mensajes: el de un lote se borra cuando tu servidor lo acepta, o unas 72 horas después de llegar.",
      scheduled: "Este espacio de trabajo no guarda el contenido de los mensajes, así que no se puede programar nada.",
      broadcasts: "Este espacio de trabajo no guarda el contenido de los mensajes, así que no puede enviar difusiones.",
      test: "Este espacio de trabajo no guarda el contenido de los mensajes, así que esta prueba no puede saber cuándo llega el tuyo.",
      send: "Este espacio de trabajo no guarda el contenido de los mensajes, así que esta prueba solo puede seguir el mensaje que envíes desde aquí.",
    },
  },
};
