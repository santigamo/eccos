import type { TwoFactorCopy } from "./en";

export const es: TwoFactorCopy = {
  code: {
    appHint: "Escribe el código de 6 dígitos de tu app de autenticación.",
    backupHint: "Escribe uno de los códigos de respaldo que guardaste al configurar la verificación en dos pasos. Cada uno sirve una sola vez.",
    codeLabel: "Código",
    backupLabel: "Código de respaldo",
    verify: "Verificar",
    verifying: "Verificando…",
    turnOn: "Activar",
    useApp: "Usar la app de autenticación",
    useBackup: "Usar un código de respaldo",
  },

  errors: {
    unavailable: "Ahora mismo no se puede verificar el código. Inténtalo de nuevo.",
    locked: (minutes?: number) =>
      `Demasiados códigos incorrectos. Espera ${minutes === undefined ? "unos minutos" : minutes === 1 ? "1 minuto" : `${minutes} minutos`} y vuelve a probar.`,
    wrongPassword: "Esa contraseña no es correcta.",
    expired: "Este inicio de sesión ha caducado. Empieza de nuevo con tu contraseña.",
    wrongCode: "Ese código no coincide. Compruébalo e inténtalo de nuevo.",
    signedOut: "Esta sesión ya no está iniciada. Recarga la página e inicia sesión.",
    used: "Ese código ya se usó. Espera a que tu app de autenticación muestre uno nuevo.",
    notEnrolled: "La verificación en dos pasos aún no está configurada en esta cuenta. Termínala en Ajustes.",
    emailCodeJustSent: "Se envió un código hace menos de un minuto. Revisa tu correo o espera y vuelve a probar.",
    emailCodeWrong: "Ese código no es correcto o ha caducado. Envía uno nuevo.",
    sendFailed: "Ahora mismo no se puede enviar el código. Inténtalo de nuevo.",
    startFailed: "Ahora mismo no se puede iniciar la configuración. Tu código sigue siendo válido: inténtalo de nuevo.",
  },

  signIn: { title: "Código de verificación", startAgain: "Empezar de nuevo" },

  panel: {
    title: "Verificación en dos pasos",
    description: "Un código de una app de autenticación al iniciar sesión. Es necesaria para conectar números y para gestionar claves de API, miembros y ajustes de webhook.",
    on: "Activada",
    onNote: "Al iniciar sesión en esta cuenta se pide un código de tu app de autenticación.",
  },

  setup: {
    password: "Tu contraseña",
    emailCode: "Código de tu correo",
    emailHint: "Hemos enviado un código a tu correo electrónico. Sirve una sola vez y durante 10 minutos.",
    emailMe: "Enviarme un código por correo",
    sending: "Enviando…",
    continue: "Continuar",
    starting: "Iniciando…",
    sendNew: "Enviar un código nuevo",
    qr: "Código QR para tu app de autenticación",
    scan: "Escanea el código con una app de autenticación o introduce esta clave a mano.",
  },

  backup: {
    title: "Códigos de respaldo",
    sheetTitle: "Guarda tus códigos de respaldo",
    sheetDescription: "La verificación en dos pasos está activada. Lo que estabas haciendo continúa en cuanto los guardes.",
    note: "La verificación en dos pasos está activada. Guárdalos ahora: cada código te permite iniciar sesión una vez si pierdes tu app de autenticación, y no volverás a verlos.",
    copy: "Copiar",
    copied: "Copiado",
    done: "Hecho",
    copyFailed: "El navegador no ha permitido copiar. Selecciona los códigos de arriba y cópialos a mano.",
  },

  stepUp: {
    "totp-required": {
      title: "Configura la verificación en dos pasos",
      prompt: "La acción que has iniciado la necesita. Configúrala aquí y la acción continúa; la página de fondo se queda como estaba.",
    },
    "reauth-required": {
      title: "Confirma que eres tú",
      prompt:
        "La acción que has iniciado necesita de nuevo tu código de verificación. Continúa en cuanto lo confirmes; la página de fondo se queda como estaba.",
    },
  },
};
