import type { ReactNode } from "react";
import { plural } from "../../i18n/format";
import type { NumbersCopy, UnconfirmedSyncs } from "./en";

const not = (hasNumber: boolean) => (hasNumber ? "Este número no está conectado" : "Esta cuenta no está conectada");
const notYet = (hasNumber: boolean) => (hasNumber ? "Este número aún no está conectado" : "Esta cuenta aún no está conectada");
const SYNC_NAMES: Record<UnconfirmedSyncs, string> = {
  contacts: "los contactos",
  history: "el historial de chats",
  both: "los contactos y el historial de chats",
};
const CONTACTS = "No se importaron tus contactos de la app WhatsApp Business";
const HISTORY = "No se importó tu historial de chats de la app WhatsApp Business";
const CONTACTS_KEPT = " Siguen en la app de tu móvil.";
const HISTORY_KEPT = " Tus chats anteriores siguen en la app de tu móvil, y Conversaciones muestra los mensajes de ahora en adelante.";

export const es: NumbersCopy = {
  page: {
    title: "Números",
    kicker: "Conexión",
    firstRunTitle: "Conecta WhatsApp",
    firstRunKicker: "Primeros pasos",
    addNumber: "+ Añadir número",
    addTitle: "Añadir otro número",
    addDescription: "Los mismos pasos que con tu primer número. Meta se abre en su propia ventana.",
    askAnAdmin: "Pide a un propietario o admin de este espacio de trabajo que conecte un número.",
    notConnected: (id: string) => `El número ${id} no está conectado aquí, así que no se puede probar.`,
  },

  table: {
    number: "Número",
    reference: "Referencia",
    status: "Estado",
    capabilities: "Recibir · Enviar · Historial",
    nextStep: "Siguiente paso",
    testSending: "Probar envío",
    howToFix: "Cómo arreglarlo",
    actionsFor: (who: string) => `Acciones de ${who}`,
    recheck: "Volver a comprobar",
    recheckWho: (who: string) => `Volver a comprobar ${who}`,
    removeNumber: "Quitar número",
    reconnect: "Reconectar",
    remove: "Quitar",
    removeWho: (label: string) => `Quitar ${label}`,
    since: (stamp: string) => `Desde ${stamp}.`,
    checkNow: "Comprobar ahora",
    checkWho: (wabaId: string) => `Comprobar ahora si ${wabaId} tiene número de teléfono`,
  },

  notes: {
    disconnected: "Desconectado de Meta",
    next: "Siguiente",
    nextBody: (count: number, links: { conversations: ReactNode | null; target: ReactNode; key: ReactNode }): ReactNode[] => [
      count === 1 ? "Este número ya funciona." : "Estos números ya funcionan.",
      ...(links.conversations ? [" Responde a tus clientes desde ", links.conversations, "."] : []),
      " Para recibir los eventos en tu propio sistema, ",
      links.target,
      "; para enviar desde tu servidor, ",
      links.key,
      ".",
    ],
    conversations: "Conversaciones",
    setTarget: "configura un destino de reenvío",
    createKey: "crea una clave de API",
    pending: "Esperando a Meta",
    pendingBody: (count: number) =>
      plural("es", count, {
        one: "Este número está registrado, pero Eccos aún no ha terminado de suscribirlo a sus webhooks de Meta. Lo sigue intentando solo. Volver a comprobar lo hace ahora.",
        other: `${count} números están registrados, pero Eccos aún no ha terminado de suscribirlos a sus webhooks de Meta. Lo sigue intentando solo. Volver a comprobar lo hace ahora.`,
      }),
    awaitingPhone: "Esperando un número de teléfono",
    awaitingPhoneBody: (count: number) =>
      `${plural("es", count, {
        one: "Hay una cuenta de WhatsApp Business conectada que aún no tiene número de teléfono. Añade uno en el Administrador de WhatsApp y aparecerá aquí solo, sin reconectar nada.",
        other: `Hay ${count} cuentas de WhatsApp Business conectadas que aún no tienen número de teléfono. Añade uno a cada una en el Administrador de WhatsApp y aparecerán aquí solas, sin reconectar nada.`,
      })} Si acabas de añadir uno, comprueba ahora.`,
    failed: "La conexión falló",
    notCoexistence: "Sin historial de la app WhatsApp Business",
    notCoexistenceBody: (count: number) =>
      plural("es", count, {
        one: "Este número se conectó como número de la app WhatsApp Business, pero Meta indica que no lo es. Envía y recibe con normalidad; sus chats y contactos de la app WhatsApp Business no se sincronizaron ni se sincronizarán.",
        other: `${count} números se conectaron como números de la app WhatsApp Business, pero Meta indica que no lo son. Envían y reciben con normalidad; sus chats y contactos de la app WhatsApp Business no se sincronizaron ni se sincronizarán.`,
      }),
    unavailable: "No se importaron algunos datos de la app WhatsApp Business",
  },

  provisioning: {
    supportPhrase: "contacta con el soporte de Eccos",
    refused: {
      contacts: {
        already_synced: `${CONTACTS}: Meta solo permite esa importación una vez por número, y ya se usó. Para repetirla, contacta con el soporte de Eccos.${CONTACTS_KEPT}`,
        history_sharing_off: `${CONTACTS}: compartir el historial estaba desactivado en la app cuando se conectó el número.${CONTACTS_KEPT}`,
        not_permitted: `${CONTACTS}: Meta rechazó la importación para este número.${CONTACTS_KEPT}`,
      },
      history: {
        already_synced: `${HISTORY}: Meta solo permite esa importación una vez por número, y ya se usó. Para repetirla, contacta con el soporte de Eccos.${HISTORY_KEPT}`,
        history_sharing_off: `${HISTORY}: compartir el historial estaba desactivado en la app cuando se conectó el número.${HISTORY_KEPT}`,
        not_permitted: `${HISTORY}: Meta rechazó la importación para este número.${HISTORY_KEPT}`,
      },
    },
    someNotImported: "No se importaron algunos datos de la app WhatsApp Business. Contacta con el soporte de Eccos.",
    recheckFailed: "No se pudo conectar este número. Mira «La conexión falló» más arriba.",
    recheckDisconnected: "Meta sigue dando este número por desconectado. Abre la app WhatsApp Business o vuelve a conectar el número.",
    recheckPending: "Meta aún no ha confirmado la suscripción. Eccos lo seguirá intentando.",
    expired: (hasNumber: boolean) =>
      `${not(hasNumber)}: se acabó el plazo de 24 horas para importar tu historial de chats de la app WhatsApp Business. La app sigue funcionando en tu móvil. Contacta con el soporte de Eccos.`,
    unconfirmed: (hasNumber: boolean, syncs: UnconfirmedSyncs) =>
      `${notYet(hasNumber)}: Eccos pidió a Meta importar ${SYNC_NAMES[syncs]} de tu app WhatsApp Business y no pudo confirmar que Meta empezara. Meta solo permite esa importación una vez, así que Eccos no volverá a pedirla por su cuenta. La app sigue funcionando en tu móvil. Contacta con el soporte de Eccos para terminar la conexión, y no vuelvas a conectar el número, ni aquí ni en otro espacio de trabajo.`,
    importStarted: (hasNumber: boolean) =>
      `${not(hasNumber)}: Eccos empezó a importar los datos de tu app WhatsApp Business y no pudo terminar. La app sigue funcionando en tu móvil. Contacta con el soporte de Eccos.`,
    setupUnfinished: (hasNumber: boolean) =>
      `${notYet(hasNumber)}: Eccos no pudo terminar la configuración. Vuelve a conectarlo; si sigue fallando, contacta con el soporte de Eccos.`,
    disconnectReasons: {
      account_deleted: "Meta indica que esta cuenta de WhatsApp Business se eliminó.",
      partner_removed: "Se quitó a Eccos como socio de esta cuenta de WhatsApp Business en Meta.",
      app_uninstalled: "Se retiró en Meta el acceso de la app de Eccos a esta cuenta de WhatsApp Business.",
      account_disabled: "Meta desactivó esta cuenta de WhatsApp Business.",
      not_found: "Meta ya no encuentra esta cuenta de WhatsApp Business, o ya no deja que Eccos la vea.",
      token_invalid: "Meta ya no acepta el acceso que esta cuenta dio a Eccos.",
      no_permission: "Eccos ya no tiene permiso para usar esta cuenta de WhatsApp Business.",
      coexistence_lapsed: "Este número ha salido de la API de WhatsApp Cloud, probablemente porque la app WhatsApp Business lleva días sin abrirse. Abre la app WhatsApp Business o vuelve a conectarlo.",
    },
    disconnectUnknown: "Meta ha dejado de permitir que Eccos use esta cuenta.",
    disconnectedWaysOut:
      "Eccos ya no puede enviar desde ella; los mensajes que Meta siga entregando seguirán llegando. Vuelve a comprobar si crees que es un error, reconéctala si la cuenta aún existe en Meta, o quítala de este espacio de trabajo.",
  },

  remove: {
    title: (label: string) => `¿Quitar ${label} de este espacio de trabajo?`,
    wholeAccount: (count: number) => `Esto quita toda la cuenta de WhatsApp Business, con sus ${count} números.`,
    consequences: (relay: boolean) => [
      "Eccos deja de recibir y enviar mensajes para ella, incluidos los envíos programados y las difusiones.",
      relay
        ? "Lo que Eccos guarda de esta cuenta se elimina al momento, sin esperar 30 días, incluidos los eventos que aún no se hayan reenviado. No se recupera aunque vuelvas a conectar la cuenta."
        : "Las conversaciones y los archivos se guardan 30 días, o menos si antes vence tu plazo de historial, y luego se eliminan. Solo vuelven si este espacio de trabajo conecta esta misma cuenta en esos 30 días.",
      "El número no se elimina en Meta: sigue en tu cuenta de WhatsApp Business.",
      "Para volver a usarlo con Eccos, conéctalo con Añadir número.",
    ],
    provisioning: "Eccos está configurando este número ahora mismo. Inténtalo de nuevo en un minuto.",
    retry: "No se pudo quitar el número. Vuelve a intentarlo.",
    cancel: "Cancelar",
    removing: "Quitando…",
    confirm: "Quitar número",
  },

  link: {
    open: "Enlace para otra persona",
    title: "Enlace de conexión para otra persona",
    description:
      "Envía este enlace a quien tenga el móvil. Conecta el número desde su propio ordenador, sin cuenta de Eccos. Vale 7 días, para una conexión.",
    sentAlready: "Este enlace ya se envió. Crea uno nuevo para volver a ver su dirección; el anterior deja de funcionar.",
    makeNew: "Crea un enlace nuevo para conectar otro número.",
    status: "Estado",
    loading: "Cargando…",
    copy: "Copiar enlace",
    copyLabels: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },
    newLink: "Nuevo enlace",
    replaces: "Un enlace nuevo sustituye a este, que deja de funcionar.",
    stepUp: {
      ownTitle: "¿Conectas tu propio número?",
      ownBody: {
        "reauth-required":
          "No necesitas un código de verificación para eso. Conéctalo aquí o copia la dirección de esta página para abrirla en otro dispositivo.",
      },
      connectHere: "Conectar aquí",
      copyPage: "Copiar dirección de la página",
      otherBody: {
        "reauth-required":
          "Un enlace de conexión permite a cualquiera que lo tenga añadir un número a este espacio de trabajo sin iniciar sesión, así que crear uno necesita de nuevo tu código de verificación.",
      },
      proceed: {
        "reauth-required": "Confirmar con código",
      },
    },
    states: {
      pending: "Aún sin abrir",
      opened: "Abierto, sin terminar",
      connected: (phone: string | null) => (phone ? `Conectado ${phone}` : "Conectado"),
      unconfirmed: "Usado, pero no se confirmó el resultado. Revisa Números.",
      expired: "Caducado",
    },
  },

  held: {
    title: "Mientras estabas en pausa",
    stored: (count: number) =>
      plural("es", count, {
        one: `${count} evento guardado que tu herramienta aún no ha visto`,
        other: `${count} eventos guardados que tu herramienta aún no ha visto`,
      }),
    lateReplies: "Si tu herramienta responde a los clientes sola, puede que reciban respuestas tarde.",
    replay: (count: number) =>
      plural("es", count, { one: `Reenviar ${count} evento guardado`, other: `Reenviar ${count} eventos guardados` }),
    askAnAdmin: "Pide a un propietario o admin de este espacio de trabajo que los reenvíe.",
    stillPaused: "El espacio de trabajo sigue en pausa, así que no se envió nada.",
    failed: "El reenvío no se completó. Vuelve a intentarlo.",
  },
};
