import type { AttachTokenCopy } from "./en";

export const es: AttachTokenCopy = {
  page: { title: "Conectar con token", kicker: "Conexión" },

  panel: {
    title: "Conectar con token",
    descriptionBefore:
      "Para un token emitido por la propia app de Meta de este despliegue: el token del número de prueba de la Cloud API, o un token de usuario del sistema de la misma app. Un espacio de trabajo gestionado conecta su propio número con ",
    connectWithMeta: "Conectar con Meta",
    descriptionAfter: " en la página Números.",
    token: "Token de acceso de Meta",
    onlyThisApp: "Solo la app de Meta de este despliegue · Los tokens de prueba caducan en cerca de un día",
    nothingStored: "No se guarda nada en este navegador. Cuando caduque un token de prueba, pega uno nuevo aquí para renovarlo: el número sigue conectado.",
    attach: "Conectar número",
    attaching: "Conectando…",
  },

  candidates: {
    intro: "Este token llega a más de una cuenta de WhatsApp Business. No se conectó nada: elige la que quieres conectar.",
    noPhone: "Sin número de teléfono",
  },

  question: {
    explain:
      "Meta aceptó este token pero no dijo a qué cuenta de WhatsApp Business llega; un token de usuario del sistema normalmente no lo dice. No se conectó nada. Introduce el ID de la cuenta si lo conoces, y se le preguntará a Meta si este token puede leerla.",
    label: "ID de la cuenta de WhatsApp Business",
    hint: "Aparece en Cuentas de WhatsApp, en la configuración del negocio · Solo dígitos",
  },
};
