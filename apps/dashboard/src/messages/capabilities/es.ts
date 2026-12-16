import type { CapabilityCopy } from "./en";

export const es: CapabilityCopy = {
  tags: {
    ready: "activo",
    pending: "pendiente",
    failed: "fallido",
    disconnected: "desconectado",
    send_unverified: "envío sin verificar",
    send_blocked: "envío bloqueado",
  },
  suspect: "Meta rechazó importar el historial (#10). Prueba el envío antes de fiarte.",
  blockLine: {
    credit_line: "La línea de crédito de otro proveedor sigue en Meta.",
    payment: "Meta ve un problema con el método de pago.",
    restricted: "Meta ha restringido esta cuenta de WhatsApp.",
  },
  fix: {
    payment: {
      title: "Meta no puede cobrar a esta cuenta",
      steps: [
        "Configuración del negocio → Facturación y pagos → Cuentas → tu cuenta de WhatsApp",
        "Métodos de pago → añade una tarjeta válida, o arregla la que falló",
      ],
      link: "Abrir facturación de Meta",
    },
    restricted: {
      title: "Meta ha restringido este número",
      steps: ["Administrador de WhatsApp → Calidad de la cuenta", "Lee la restricción y pide una revisión si es un error"],
      link: "Abrir Administrador de WhatsApp",
    },
    credit_line: {
      title: "Meta aún no deja enviar este número",
      steps: [
        "Configuración del negocio → Facturación y pagos → Cuentas → tu cuenta de WhatsApp",
        "Métodos de pago → Establecer como predeterminado en tu tarjeta",
        "Si la línea del proveedor anterior no aparece como eliminada, pídele que la revoque",
      ],
      link: "Abrir facturación de Meta",
    },
  },
  owner: (name: string | null, id: string) =>
    `Arregla la facturación en el portfolio ${name ? `${name} (ID ${id})` : `con ID ${id}`}, el propietario de esta cuenta de WhatsApp.`,
  marks: {
    receive: "Recibir",
    send: "Enviar",
    history: {
      imported: "Historial",
      partial: "Historial importado en parte",
      pending: "Historial",
      not_imported: "Historial no importado",
      not_applicable: "Sin historial que importar",
    },
    words: { yes: "verificado", open: "aún sin verificar", no: "bloqueado" },
  },
  bulkRefusal: {
    send_not_verified: "Prueba el envío primero: este número aún no ha entregado ningún mensaje.",
    send_blocked: "Meta rechaza los envíos de este número. Arréglalo en Números.",
  },
  bulkBanner: {
    blockedTitle: "Meta rechaza los envíos de este número",
    howToFix: "Cómo arreglarlo",
    broadcastTitle: "Prueba el envío antes de difundir",
    scheduledTitle: "Prueba el envío antes de programar",
    line: "Las respuestas sueltas desde la bandeja y la API siguen funcionando.",
    testSending: "Probar envío",
  },
  held: {
    send_not_verified: "Sale cuando se verifique el envío, o caduca.",
    send_blocked: "Sale cuando Meta deje enviar a este número, o caduca.",
  },
  stalled: {
    arrival: "Aún no ha llegado ningún mensaje con el código.",
    delivery: "Meta aún no ha confirmado la entrega.",
  },
};
