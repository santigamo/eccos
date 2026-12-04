import { plural } from "../../i18n/format";
import type { ErrorCopy } from "./en";

const CREDIT_LINE = {
  title: "Meta rechazó los envíos de este número",
  detail:
    "Suele ser que la línea de crédito de un proveedor anterior sigue vinculada en Meta. Mira Cómo arreglarlo en Números.",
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
      "totp-required": {
        title: "Configura la verificación en dos pasos",
        detail:
          "Esta acción está protegida. Configura la verificación en dos pasos en Ajustes y vuelve a intentarlo.",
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
      title: "Los envíos están en pausa",
      detail:
        "Este espacio de trabajo no tiene una suscripción activa, así que no se ha enviado nada. Reactívala en Ajustes, en Facturación.",
    },
    rate_limited: {
      title: "Límite de envíos alcanzado",
      detail:
        "Este espacio de trabajo ha llegado a su límite de envíos. Se comparte con la API, así que espera un momento y vuelve a intentarlo.",
    },
    no_phone: {
      title: "El número ya no está disponible",
      detail:
        "Ese número ya no está registrado en esta cuenta de WhatsApp Business. Recarga la página y elige otro.",
    },
    recipient_not_allowlisted: {
      title: "Destinatario no permitido",
      detail:
        "Este destinatario no está en la lista permitida del número de prueba. Añádelo en WhatsApp > Configuración de la API, en el App Dashboard de Meta, y vuelve a intentarlo.",
    },
    template_not_found: {
      title: "Plantilla no disponible",
      detail:
        "Meta no tiene una traducción aprobada de esta plantilla en el idioma elegido. Revisa su estado en el Administrador de WhatsApp.",
    },
    in_progress: {
      title: "Envío sin confirmar",
      detail:
        "Un intento anterior de este envío no se ha confirmado y puede que ya se haya enviado. Revisa la conversación antes de volver a enviar.",
    },
    unknown: {
      title: "Envío sin confirmar",
      detail:
        "Meta no confirmó este envío, así que puede que ya se haya enviado. Revisa la conversación antes de volver a enviar.",
    },
    key_reused: {
      title: "Envío no repetido",
      detail:
        "Este envío ya se usó para otro mensaje. Recarga la página y vuelve a intentarlo.",
    },
    parameter_mismatch: {
      title: "Los parámetros no coinciden",
      detail:
        "Meta esperaba otros parámetros para esta plantilla. Puede que su contenido aprobado haya cambiado desde que se cargó la página.",
    },
    window_closed: {
      title: "Fuera de la ventana de 24 horas",
      detail:
        "WhatsApp solo permite texto libre en las 24 horas siguientes al último mensaje del cliente. Envía una plantilla aprobada.",
    },
    graph: {
      title: "Meta rechazó el envío",
      detail: "Meta rechazó el mensaje sin decir por qué.",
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
      "131047": {
        title: "Fuera de la ventana de 24 horas",
        detail:
          "El cliente no ha escrito en las últimas 24 horas, así que WhatsApp solo acepta una plantilla aprobada. Envía una plantilla para retomar la conversación.",
      },
      "131026": {
        title: "El destinatario no puede recibir mensajes",
        detail:
          "El número no está en WhatsApp, tiene una app desactualizada o no ha aceptado las últimas condiciones de WhatsApp. Pide al cliente que actualice WhatsApp y que escriba primero a este número.",
      },
      "131049": {
        title: "Retenido por Meta",
        detail:
          "Meta no entregó este mensaje para cuidar la participación del cliente, normalmente porque ha recibido muchos mensajes de marketing. No es un error de Eccos: inténtalo más tarde en vez de reenviarlo ahora.",
      },
      "131050": {
        title: "El cliente dejó de recibir mensajes de marketing",
        detail:
          "El cliente decidió no recibir más mensajes de marketing de esta empresa. No lo reintentes.",
      },
      "131051": {
        title: "Tipo de mensaje no admitido",
        detail:
          "WhatsApp no admite este tipo de mensaje. Envíalo con un tipo admitido.",
      },
      "131053": {
        title: "Falló la subida del archivo",
        detail:
          "Meta no pudo subir el archivo de este mensaje. Comprueba que el tipo y el tamaño sean compatibles y vuelve a enviar.",
      },
      "131056": {
        title: "Demasiados mensajes a este cliente",
        detail:
          "Este número envió demasiados mensajes al mismo cliente en poco tiempo. Espera antes de volver a escribirle; el resto de clientes no se ven afectados.",
      },
      "130429": {
        title: "Límite de velocidad alcanzado",
        detail:
          "Este número alcanzó el límite de mensajes por segundo de Meta. Espera un momento y vuelve a enviar, o envía más despacio.",
      },
      "10": CREDIT_LINE,
      "2593184": CREDIT_LINE,
      "131005": {
        title: "Meta denegó el acceso",
        detail:
          "Meta no deja a Eccos enviar desde este número: es un problema de permisos en Meta, a menudo con el nuevo modelo de cuentas de los números que también usan la app WhatsApp Business. La app sigue funcionando en tu móvil y los mensajes entrantes siguen llegando. Contacta con el soporte de Eccos y no vuelvas a conectar el número: no lo arregla.",
      },
      "131042": {
        title: "Problema de pago",
        detail:
          "Meta encontró un problema con el método de pago de esta cuenta de WhatsApp Business. Revisa la facturación en el Administrador de WhatsApp.",
      },
      "131031": {
        title: "Cuenta bloqueada",
        detail:
          "Meta bloqueó esta cuenta de WhatsApp Business, normalmente por incumplir una política. Mira su estado en el Administrador de WhatsApp.",
      },
      "368": {
        title: "Bloqueada por incumplir una política",
        detail:
          "Meta restringió esta cuenta de WhatsApp Business por incumplir una política de la plataforma. Revisa la infracción en el Administrador de WhatsApp.",
      },
      "132000": {
        title: "Los parámetros no coinciden",
        detail:
          "El envío no rellenó las variables de la plantilla como se aprobó. Revisa la plantilla y envía todos los valores que espera.",
      },
      "132001": {
        title: "Plantilla no disponible",
        detail:
          "La plantilla no existe en este idioma o aún no está aprobada. Comprueba su nombre, idioma y estado en Plantillas.",
      },
      "132015": {
        title: "Plantilla en pausa",
        detail:
          "Meta pausó esta plantilla por baja calidad. Edítala y vuelve a enviar cuando Meta la apruebe.",
      },
      "132016": {
        title: "Plantilla desactivada",
        detail:
          "Meta desactivó esta plantilla de forma definitiva tras varias pausas por baja calidad. Crea una plantilla nueva con otro contenido.",
      },
    },
    unknown: {
      title: "Error de Meta",
      noDescription: "La consola aún no tiene descripción para este código.",
      noReason: "Meta no dijo por qué.",
    },
  },

  /** What a failure screen offers to do next. */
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
};
