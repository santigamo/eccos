import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

const CREDIT_LINE: ErrorCopy["meta"]["codes"]["10"] = {
  title: "Envíos no disponibles para este número",
  detail:
    "Meta no permite enviar desde este número, normalmente porque sigue vinculado el método de pago de un proveedor anterior.",
  action: { label: "Números: Cómo arreglarlo", to: "numbers" },
};

const WINDOW_CLOSED: ErrorCopy["send"]["window_closed"] = {
  title: "Fuera de la ventana de 24 horas",
  detail:
    "Han pasado más de 24 horas desde el último mensaje del cliente, por lo que solo se puede enviar una plantilla aprobada.",
};

const TEMPLATE_NOT_FOUND: ErrorCopy["send"]["template_not_found"] = {
  title: "Plantilla no disponible",
  detail:
    "La plantilla no tiene una versión aprobada en este idioma.",
  action: { label: "Ir a Plantillas", to: "templates" },
};

export const es: ErrorCopy = {
  failure: {
    unauthenticated: {
      title: "Sesión cerrada",
      detail: "Esta sesión ya no está iniciada. Vuelve a entrar para seguir.",
    },
    unreachable: { title: "No se puede contactar con el gateway" },
    forbidden: {
      "no-organization": {
        title: "Aún no tienes espacio de trabajo",
        detail:
          "Esta cuenta no pertenece a ningún espacio de trabajo. Crea uno para conectar un número de WhatsApp, o pide a un admin que te invite al suyo.",
      },
      "select-organization": {
        title: "Elige un espacio de trabajo",
        detail:
          "Perteneces a más de un espacio de trabajo y esta sesión no tiene ninguno elegido. Escoge en el que quieres trabajar.",
      },
      "not-a-member": {
        title: "No es tu espacio de trabajo",
        detail:
          "Esta sesión no es miembro del espacio de trabajo que ha pedido. Entra con la cuenta que pertenece a él, o pide una invitación a un admin.",
      },
      "missing-permission": {
        title: "Tu rol no lo permite",
        detail:
          "Tu rol en este espacio de trabajo no permite hacer esto. Pide a un propietario o a un admin que lo amplíe.",
      },
      "reauth-required": {
        title: "Confirma que eres tú",
        detail:
          "Esta acción vuelve a pedir tu código de verificación. Inténtalo otra vez y confírmalo cuando se te pida.",
      },
      "workspace-changed": {
        title: "Has cambiado de espacio de trabajo",
        detail:
          "Cambiaste de espacio de trabajo en otra pestaña. Recarga esta página.",
      },
      other: { title: "No permitido" },
    },
  },

  readiness: {
    "no-public-origin":
      "Este gateway aún no está preparado para conectar: no tiene dirección pública. Pregunta a quien lo gestiona.",
    "account-inactive":
      "La cuenta de este espacio de trabajo no está activa, así que no se pueden conectar números.",
  },

  connect: {
    failures: {
      state:
        "El intento de conexión caducó antes de que Meta respondiera. Vuelve a empezar.",
      denied:
        "Meta terminó la conexión antes de añadir un número. Aquí no ha cambiado nada.",
      owned:
        "Esa cuenta de WhatsApp Business ya está conectada a otro espacio de trabajo de Eccos. Aquí no se ha añadido nada. Si es de tu negocio, pide a un admin de ese espacio que te invite.",
      no_waba:
        "Ese inicio de sesión de Meta aún no tiene cuenta de WhatsApp Business. Crea una y vuelve a conectar.",
      subscription_required:
        "Este espacio de trabajo no puede añadir números nuevos, así que los nuevos se han quedado fuera.",
      failed: "No se pudo completar la conexión. Vuelve a intentarlo.",
    },
    subscriptionRequired:
      "Para añadir un número nuevo hace falta una suscripción activa, así que los nuevos se han quedado fuera.",
    openBilling: "Abrir facturación",
    skipped: (count: number) =>
      plural("es", count, {
        one: `Se omitió ${count} cuenta de WhatsApp Business: ya está conectada a otro espacio de trabajo de Eccos.`,
        other: `Se omitieron ${count} cuentas de WhatsApp Business: ya están conectadas a otro espacio de trabajo de Eccos.`,
      }),
    ownedByYourWorkspace: (name: string) =>
      `Esa cuenta de WhatsApp Business ya está conectada a tu espacio de trabajo «${name}». Aquí no se ha añadido nada. Abre ese espacio para usar el número.`,
    cancelled:
      "Se cerró la ventana de Meta antes de conectar un número. No ha cambiado nada. Vuelve a empezar cuando quieras.",
    cancelledAtQr:
      "Se cerró la ventana de Meta en el paso del código QR. No ha cambiado nada. Si Meta dijo que el número no tiene actividad, úsalo en la app WhatsApp Business durante una semana y vuelve a intentarlo.",
    popupBlocked: (host: string) =>
      `Tu navegador bloqueó la ventana de Meta. Pulsa el icono de ventana bloqueada a la derecha de la dirección (o abre el candado y luego Configuración del sitio), permite las ventanas emergentes de ${host} y vuelve a pulsar.`,
    popupHint: (host: string) =>
      `¿No ves la ventana de Meta? Puede estar detrás de esta. Si no se abrió nada, permite las ventanas emergentes de ${host} y vuelve a empezar.`,
    notPrepared:
      "No se pudo preparar la conexión. Cierra la ventana de Meta y vuelve a empezar.",
    closeAndRetry: "Cierra la ventana de Meta y vuelve a intentarlo.",
    sdkRequired:
      "Para conectar un número que ya está en la app WhatsApp Business hace falta el script de Meta, y no se ha cargado. Revisa si tienes un bloqueador o una extensión y vuelve a intentarlo. No uses la otra opción: sacaría el número de la app.",
    unexpected: (detail: string) =>
      `Algo ha fallado (${detail}). Vuelve a intentarlo.`,
  },

  send: {
    subscription_required: {
      title: "Envíos en pausa",
      detail:
        "Este espacio de trabajo no tiene una suscripción activa y el mensaje no se ha enviado.",
      action: { label: "Reactivar la suscripción", to: "billing" },
    },
    account_suspended: {
      title: "Espacio de trabajo suspendido",
      detail: "Eccos ha suspendido este espacio de trabajo y el mensaje no se ha enviado.",
      action: { label: "Contactar con el soporte", to: "support" },
    },
    waba_suspended: {
      title: "Cuenta de WhatsApp Business suspendida",
      detail:
        "Eccos ha suspendido esta cuenta de WhatsApp Business y el mensaje no se ha enviado. Las demás cuentas del espacio de trabajo no se ven afectadas.",
      action: { label: "Contactar con el soporte", to: "support" },
    },
    rate_limited: {
      title: "Límite de envíos alcanzado",
      detail:
        "El espacio de trabajo ha alcanzado su límite de envíos, compartido con la API. El mensaje no se ha enviado; vuelve a intentarlo en unos minutos.",
    },
    no_phone: {
      title: "Número no disponible",
      detail:
        "Este número ya no está registrado en la cuenta de WhatsApp Business. Recarga la página y selecciona otro número.",
      action: { label: "Ir a Números", to: "numbers" },
    },
    recipient_not_allowlisted: {
      title: "Destinatario no autorizado",
      detail:
        "Los números de prueba de Meta solo envían a destinatarios autorizados. Puedes añadirlo en WhatsApp > Configuración de la API.",
      action: { label: "Abrir el App Dashboard", to: "meta-apps" },
    },
    template_not_found: TEMPLATE_NOT_FOUND,
    in_progress: {
      title: "Envío pendiente de confirmar",
      detail:
        "Un intento anterior de este envío no se ha confirmado y es posible que el mensaje ya se haya enviado. Revisa la conversación antes de reenviarlo.",
    },
    unknown: {
      title: "Envío pendiente de confirmar",
      detail:
        "Meta no ha confirmado el envío y es posible que el mensaje ya se haya enviado. Revisa la conversación antes de reenviarlo.",
    },
    key_reused: {
      title: "Envío duplicado",
      detail:
        "Este envío ya se utilizó para otro mensaje. Recarga la página y vuelve a enviarlo.",
    },
    parameter_mismatch: {
      title: "Parámetros de la plantilla incorrectos",
      detail:
        "Los valores enviados no coinciden con la plantilla aprobada, que puede haber cambiado. Recarga la página y vuelve a enviarla.",
      action: { label: "Ir a Plantillas", to: "templates" },
    },
    window_closed: WINDOW_CLOSED,
    graph: {
      title: "No se ha podido enviar el mensaje",
      detail:
        "Meta no ha indicado el motivo. Si el problema continúa, contacta con el soporte de Eccos.",
      action: { label: "Contactar con el soporte", to: "support" },
    },
  },

  createTemplate: {
    name_taken: {
      title: "Nombre ya en uso",
      detail:
        "Ya existe una plantilla con este nombre en este idioma. Elige otro nombre, o gestiona la existente en el Administrador de WhatsApp.",
    },
    invalid: {
      title: "Meta rechazó la plantilla",
      detail:
        "Algo en el nombre, el idioma o el cuerpo no cumple las reglas de formato de Meta.",
    },
    rate_limited: {
      title: "Límite de creación alcanzado",
      detail:
        "Meta está limitando la creación de plantillas de esta cuenta. Espera unos minutos y vuelve a intentarlo.",
    },
    sample_unavailable: {
      title: "Vuelve a subir el archivo del encabezado",
      detail: "Meta no devolvió la muestra que usa esta plantilla. Elige el archivo otra vez en el encabezado y envíala.",
    },
    graph: {
      title: "Meta rechazó la plantilla",
      detail: "Meta rechazó la plantilla sin decir por qué.",
    },
  },

  editTemplate: {
    not_found: {
      title: "Plantilla no encontrada",
      detail:
        "Esta traducción ya no está en esta cuenta de WhatsApp Business. Recarga la lista y vuelve a intentarlo.",
    },
    invalid: {
      title: "Meta rechazó la edición",
      detail:
        "O el contenido no cumple las reglas de formato de Meta, o la plantilla no se puede editar ahora mismo. Solo se pueden editar las plantillas aprobadas, rechazadas o en pausa.",
    },
    rate_limited: {
      title: "Demasiadas solicitudes",
      detail:
        "Meta está limitando los cambios de plantillas de esta cuenta. Espera unos minutos y vuelve a intentarlo.",
    },
    sample_unavailable: {
      title: "Vuelve a subir el archivo del encabezado",
      detail: "Meta no devolvió la muestra que usa esta plantilla. Elige el archivo otra vez en el encabezado y envíala.",
    },
    graph: {
      title: "Meta rechazó la edición",
      detail: "Meta rechazó la edición sin decir por qué.",
    },
  },

  tokenConnect: {
    foreign_app: {
      title: "Otra app emitió este token",
      detail:
        "Meta solo deja que una app inspeccione los tokens que ha emitido ella misma, y este viene de otra app. Para conectar un número que es de tu empresa, usa Conectar con Meta en la página Números.",
    },
    invalid_token: {
      title: "Meta ya no acepta este token",
      detail:
        "Ha caducado o se ha revocado. El token de prueba del App Dashboard dura aproximadamente un día: copia uno nuevo y pégalo aquí.",
    },
    no_waba: {
      title: "No se ha indicado ninguna cuenta de WhatsApp",
      detail:
        "Meta no dijo a qué cuenta de WhatsApp Business llega este token. No se ha vinculado nada. Escribe el id de la cuenta y se le preguntará a Meta si este token puede leerla.",
    },
    no_access: {
      title: "Este token no puede leer esa cuenta",
      detail: (metaSaid: string | null) =>
        `Meta no dejó que este token leyera la cuenta de WhatsApp Business que indicaste. Revisa el id y que la cuenta esté asignada al usuario del sistema del token con permisos de WhatsApp.${metaSaid ? ` Meta dijo: ${metaSaid}` : ""}`,
    },
    no_phone: {
      title: "Esa cuenta no tiene ningún número",
      detail:
        "Meta dejó que este token leyera la cuenta de WhatsApp Business que indicaste, pero no tiene ningún número de teléfono. Añade uno en el Administrador de WhatsApp y vuelve a vincular.",
    },
    multiple: {
      title: "Hay más de una cuenta",
      detail:
        "Este token llega a varias cuentas de WhatsApp Business. Elige la que quieres conectar: no se ha vinculado nada.",
    },
    owned: {
      title: "Ya está conectada en otro sitio",
      detail:
        "Esta cuenta de WhatsApp Business pertenece a otro espacio de trabajo de Eccos. Hay que desconectarla allí antes de vincularla aquí.",
    },
    subscription_required: {
      title: "No se pueden añadir números",
      detail:
        "Este espacio de trabajo no puede añadir números nuevos, así que no se ha vinculado nada.",
    },
    failed: {
      title: "Meta rechazó la conexión",
      detail: "Meta rechazó la conexión sin decir por qué.",
    },
  },

  meta: {
    codes: {
      "131047": WINDOW_CLOSED,
      "131026": {
        title: "El destinatario no puede recibir mensajes",
        detail:
          "El número no tiene WhatsApp, usa una versión antigua o no ha aceptado las condiciones actuales. El cliente puede actualizar la app y escribir primero a este número.",
      },
      "131049": {
        title: "Mensaje no entregado por Meta",
        detail:
          "Meta limita los mensajes de marketing que recibe cada cliente y no ha entregado este. Te recomendamos no reenviarlo de inmediato y volver a intentarlo más adelante.",
      },
      "131050": {
        title: "El cliente no recibe mensajes de marketing",
        detail:
          "El cliente ha desactivado los mensajes de marketing de tu empresa, por lo que no es posible enviarle este tipo de plantillas.",
      },
      "131051": {
        title: "Tipo de mensaje no admitido",
        detail:
          "WhatsApp no admite este tipo de mensaje. Envíalo con un formato compatible.",
      },
      "131053": {
        title: "No se ha podido subir el archivo",
        detail:
          "Meta no ha podido procesar el archivo adjunto. Comprueba que el formato y el tamaño sean compatibles con WhatsApp y vuelve a enviarlo.",
      },
      "131056": {
        title: "Demasiados mensajes a este cliente",
        detail:
          "Se han enviado demasiados mensajes a este cliente en poco tiempo. Espera unos minutos antes de volver a escribirle; el resto de clientes no se ven afectados.",
      },
      "130429": {
        title: "Límite de velocidad alcanzado",
        detail:
          "El número ha superado el límite de mensajes por segundo de Meta. Espera unos segundos y vuelve a enviar el mensaje.",
      },
      "10": CREDIT_LINE,
      "2593184": CREDIT_LINE,
      "131005": {
        title: "Envíos no disponibles para este número",
        detail:
          "Meta ha denegado el permiso de envío para este número. La recepción de mensajes no se ve afectada. Para restablecer los envíos, contacta con el soporte de Eccos.",
        action: { label: "Contactar con el soporte", to: "support" },
      },
      "131042": {
        title: "Problema con el método de pago",
        detail:
          "Meta no ha podido cobrar en el método de pago de esta cuenta de WhatsApp Business.",
        action: { label: "Abrir pagos de Meta", to: "meta-billing" },
      },
      "131031": {
        title: "Cuenta bloqueada por Meta",
        detail:
          "Meta ha bloqueado esta cuenta de WhatsApp Business por un posible incumplimiento de sus políticas. Puedes consultar el motivo y solicitar una revisión.",
        action: { label: "Abrir Administrador de WhatsApp", to: "meta-account" },
      },
      "368": {
        title: "Cuenta restringida por Meta",
        detail:
          "Meta ha restringido esta cuenta por un incumplimiento de sus políticas. Puedes consultar el motivo y la duración.",
        action: { label: "Abrir Administrador de WhatsApp", to: "meta-account" },
      },
      "132000": {
        title: "Parámetros de la plantilla incorrectos",
        detail:
          "Faltan valores o no coinciden con las variables de la plantilla aprobada. Revisa la plantilla y envía todos los valores que requiere.",
        action: { label: "Ir a Plantillas", to: "templates" },
      },
      "132001": TEMPLATE_NOT_FOUND,
      "132015": {
        title: "Plantilla en pausa",
        detail:
          "Meta ha pausado esta plantilla por su baja calidad. Puedes editarla y volver a enviarla cuando Meta la apruebe.",
        action: { label: "Ir a Plantillas", to: "templates" },
      },
      "132016": {
        title: "Plantilla desactivada",
        detail:
          "Meta ha desactivado esta plantilla de forma permanente tras varias pausas. Es necesario crear una plantilla nueva con otro contenido.",
        action: { label: "Ir a Plantillas", to: "templates" },
      },
    },
    unknown: {
      title: "No se ha podido enviar el mensaje",
      noDescription: "La consola todavía no tiene una descripción para este código.",
      noReason: "Meta no ha indicado el motivo.",
      action: { label: "Contactar con el soporte", to: "support" },
    },
    supportSubject: (code: string | null, phoneNumberId: string | null) =>
      `Error de envío${code ? ` ${code}` : ""}${phoneNumberId ? `, número ${phoneNumberId}` : ""}`,
  },

  actions: {
    signIn: "Iniciar sesión",
    createWorkspace: "Crear un espacio de trabajo",
    yourWorkspaces: "Tus espacios de trabajo",
    openWorkspace: (name: string) => `Abrir ${name}`,
  },

  gatewayCard: {
    title: "No se puede contactar con el gateway",
    before:
      "El panel no pudo conectar con el gateway a través del service binding",
    after: ".",
    hint: "Si persiste, comprueba que el Worker del gateway esté desplegado y que el service binding apunte a él, y recarga la página.",
  },

  workspaceSwitch: (detail: string) =>
    `No se ha podido cambiar de espacio de trabajo (${detail}). Vuelve a intentarlo.`,

  recheck: (detail: string) =>
    `La comprobación no se ha completado (${detail}). Vuelve a intentarlo en un momento.`,
  recheckSubscription:
    "Para recuperar este número hace falta una suscripción activa, porque otro número ya usa el gratuito.",
};
