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
    olderDeleted: "Las conversaciones y los contactos más antiguos se borran en todos los números de este espacio de trabajo.",
    save: "Guardar",
    saving: "Guardando…",
  },

  twoFactor: {
    title: "Verificación en dos pasos",
    description:
      "Un código de una app de autenticación al iniciar sesión. Conectar números, claves de API, miembros y ajustes de webhook lo requieren.",
    on: "Activada",
    onBody: "Al iniciar sesión en esta cuenta se pide un código de tu app de autenticación.",
    emailCode: "Código de tu correo",
    emailHint: "Hemos enviado un código a tu dirección de correo. Sirve una vez, durante 10 minutos.",
    password: "Tu contraseña",
    continue: "Continuar",
    starting: "Iniciando…",
    emailMe: "Envíame un código por correo",
    sending: "Enviando…",
    sendNew: "Enviar un código nuevo",
    invalidPassword: "Esa contraseña no es correcta.",
    codeJustSent: "Se envió un código hace menos de un minuto. Revisa tu correo, o espera e inténtalo de nuevo.",
    codeRequired: "Ese código no es correcto o ha caducado. Envía uno nuevo.",
    couldNotSend: "No se pudo enviar el código ahora mismo. Inténtalo de nuevo.",
    couldNotStart: "No se pudo iniciar la configuración ahora mismo. Tu código sigue siendo válido: inténtalo de nuevo.",
    qr: "Código QR para tu app de autenticación",
    scan: "Escanea el código con una app de autenticación, o introduce esta clave a mano.",
    backupTitle: "Códigos de respaldo",
    backupWarning:
      "La verificación en dos pasos está activada. Guárdalos ahora: cada código te permite iniciar sesión una vez si pierdes tu app de autenticación, y no volverás a verlos.",
    copy: "Copiar",
    copied: "Copiado",
    done: "Hecho",
    copyFailed: "El navegador no dejó copiar. Selecciona los códigos de arriba y cópialos a mano.",
    saveCodes: "Guarda tus códigos de respaldo",
    saveCodesBody: "La verificación en dos pasos está activada. Lo que estabas haciendo continúa en cuanto los guardes.",
  },

  stepUp: {
    "totp-required": {
      title: "Configura la verificación en dos pasos",
      prompt:
        "La acción que empezaste la necesita. Configúrala aquí y la acción continúa; la página de detrás queda como la dejaste.",
    },
    "reauth-required": {
      title: "Confirma que eres tú",
      prompt:
        "La acción que empezaste vuelve a pedir tu código de verificación. Continúa cuando lo confirmes; la página de detrás queda como la dejaste.",
    },
    unavailable: "No se pudo verificar el código ahora mismo. Inténtalo de nuevo.",
    locked: (minutes?: number) =>
      `Demasiados códigos incorrectos. Espera ${minutes === undefined ? "unos minutos" : plural("es", minutes, { one: `${minutes} minuto`, other: `${minutes} minutos` })} y vuelve a intentarlo.`,
    signedOut: "Esta sesión ya no está iniciada. Recarga la página e inicia sesión.",
    used: "Ese código ya se usó. Espera a que tu app de autenticación muestre uno nuevo.",
    notEnrolled: "La verificación en dos pasos aún no está configurada en esta cuenta. Termínala en Ajustes.",
    invalidCode: "Ese código no coincide. Compruébalo e inténtalo de nuevo.",
  },
};
