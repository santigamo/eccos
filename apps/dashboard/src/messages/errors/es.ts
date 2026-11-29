import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

export const es: ErrorCopy = {
  failure: {
    unauthenticated: { title: "Sesión cerrada", detail: "Esta sesión ya no está iniciada. Vuelve a entrar para seguir." },
    unreachable: { title: "No se puede contactar con el gateway" },
    forbidden: {
      "no-organization": {
        title: "Aún no tienes espacio de trabajo",
        detail: "Esta cuenta no pertenece a ningún espacio de trabajo. Crea uno para conectar un número de WhatsApp, o pide a un admin que te invite al suyo.",
      },
      "select-organization": {
        title: "Elige un espacio de trabajo",
        detail: "Perteneces a más de un espacio de trabajo y esta sesión no tiene ninguno elegido. Escoge en el que quieres trabajar.",
      },
      "not-a-member": {
        title: "No es tu espacio de trabajo",
        detail: "Esta sesión no es miembro del espacio de trabajo que ha pedido. Entra con la cuenta que pertenece a él, o pide una invitación a un admin.",
      },
      "missing-permission": {
        title: "Tu rol no lo permite",
        detail: "Tu rol en este espacio de trabajo no permite hacer esto. Pide a un propietario o a un admin que lo amplíe.",
      },
      "totp-required": {
        title: "Configura la verificación en dos pasos",
        detail: "Esta acción está protegida. Configura la verificación en dos pasos en Ajustes y vuelve a intentarlo.",
      },
      "reauth-required": {
        title: "Confirma que eres tú",
        detail: "Esta acción vuelve a pedir tu código de verificación. Inténtalo otra vez y confírmalo cuando se te pida.",
      },
      "workspace-changed": { title: "Has cambiado de espacio de trabajo", detail: "Cambiaste de espacio de trabajo en otra pestaña. Recarga esta página." },
      other: { title: "No permitido" },
    },
  },

  readiness: {
    "no-public-origin": "Este gateway aún no está preparado para conectar: no tiene dirección pública. Pregunta a quien lo gestiona.",
    "account-inactive": "La cuenta de este espacio de trabajo no está activa, así que no se pueden conectar números.",
  },

  connect: {
    failures: {
      state: "El intento de conexión caducó antes de que Meta respondiera. Vuelve a empezar.",
      denied: "Meta terminó la conexión antes de añadir un número. Aquí no ha cambiado nada.",
      owned:
        "Esa cuenta de WhatsApp Business ya está conectada a otro espacio de trabajo de Eccos. Aquí no se ha añadido nada. Si es de tu negocio, pide a un admin de ese espacio que te invite.",
      no_waba: "Ese inicio de sesión de Meta aún no tiene cuenta de WhatsApp Business. Crea una y vuelve a conectar.",
      subscription_required: "Este espacio de trabajo no puede añadir números nuevos, así que los nuevos se han quedado fuera.",
      failed: "No se pudo completar la conexión. Vuelve a intentarlo.",
    },
    subscriptionRequired: "Para añadir un número nuevo hace falta una suscripción activa, así que los nuevos se han quedado fuera.",
    openBilling: "Abrir facturación",
    skipped: (count: number) =>
      plural("es", count, {
        one: "Se omitió 1 cuenta de WhatsApp Business: ya está conectada a otro espacio de trabajo de Eccos.",
        other: `Se omitieron ${count} cuentas de WhatsApp Business: ya están conectadas a otro espacio de trabajo de Eccos.`,
      }),
    ownedByYourWorkspace: (name: string) =>
      `Esa cuenta de WhatsApp Business ya está conectada a tu espacio de trabajo «${name}». Aquí no se ha añadido nada. Abre ese espacio para usar el número.`,
    cancelled: "Se cerró la ventana de Meta antes de conectar un número. No ha cambiado nada. Vuelve a empezar cuando quieras.",
    cancelledAtQr:
      "Se cerró la ventana de Meta en el paso del código QR. No ha cambiado nada. Si Meta dijo que el número no tiene actividad, úsalo en la app WhatsApp Business durante una semana y vuelve a intentarlo.",
    popupBlocked: (host: string) =>
      `Tu navegador bloqueó la ventana de Meta. Pulsa el icono de ventana bloqueada a la derecha de la dirección (o abre el candado y luego Configuración del sitio), permite las ventanas emergentes de ${host} y vuelve a pulsar.`,
    popupHint: (host: string) =>
      `¿No ves la ventana de Meta? Puede estar detrás de esta. Si no se abrió nada, permite las ventanas emergentes de ${host} y vuelve a empezar.`,
    notPrepared: "No se pudo preparar la conexión. Cierra la ventana de Meta y vuelve a empezar.",
    closeAndRetry: "Cierra la ventana de Meta y vuelve a intentarlo.",
    sdkRequired:
      "Para conectar un número que ya está en la app WhatsApp Business hace falta el script de Meta, y no se ha cargado. Revisa si tienes un bloqueador o una extensión y vuelve a intentarlo. No uses la otra opción: sacaría el número de la app.",
    unexpected: (detail: string) => `Algo ha fallado (${detail}). Vuelve a intentarlo.`,
  },

  send: {
    subscription_required: {
      title: "Los envíos están en pausa",
      detail: "Este espacio de trabajo no tiene una suscripción activa, así que no se ha enviado nada. Reactívala en Ajustes, en Facturación.",
    },
    rate_limited: {
      title: "Límite de envíos alcanzado",
      detail: "Este espacio de trabajo ha llegado a su límite de envíos. Se comparte con la API, así que espera un momento y vuelve a intentarlo.",
    },
    no_phone: {
      title: "El número ya no está disponible",
      detail: "Ese número ya no está registrado en esta cuenta de WhatsApp Business. Recarga la página y elige otro.",
    },
    recipient_not_allowlisted: {
      title: "Destinatario no permitido",
      detail:
        "Este destinatario no está en la lista permitida del número de prueba. Añádelo en WhatsApp > Configuración de la API, en el App Dashboard de Meta, y vuelve a intentarlo.",
    },
    template_not_found: {
      title: "Plantilla no disponible",
      detail: "Meta no tiene una traducción aprobada de esta plantilla en el idioma elegido. Revisa su estado en el Administrador de WhatsApp.",
    },
    in_progress: {
      title: "Envío sin confirmar",
      detail: "Un intento anterior de este envío no se ha confirmado y puede que ya se haya enviado. Revisa la conversación antes de volver a enviar.",
    },
    unknown: {
      title: "Envío sin confirmar",
      detail: "Meta no confirmó este envío, así que puede que ya se haya enviado. Revisa la conversación antes de volver a enviar.",
    },
    key_reused: {
      title: "Envío no repetido",
      detail: "Este envío ya se usó para otro mensaje. Recarga la página y vuelve a intentarlo.",
    },
    parameter_mismatch: {
      title: "Los parámetros no coinciden",
      detail: "Meta esperaba otros parámetros para esta plantilla. Puede que su contenido aprobado haya cambiado desde que se cargó la página.",
    },
    window_closed: {
      title: "Fuera de la ventana de 24 horas",
      detail: "WhatsApp solo permite texto libre en las 24 horas siguientes al último mensaje del cliente. Envía una plantilla aprobada.",
    },
    graph: { title: "Meta rechazó el envío", detail: "Meta rechazó el mensaje sin decir por qué." },
  },
};
