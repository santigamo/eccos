import type { AlertsCopy } from "./en";

export const es: AlertsCopy = {
  yourNumber: "tu número",
  send_blocked: {
    title: (phone: string) => `Meta rechaza los mensajes de ${phone}`,
    action: "Cómo arreglarlo",
  },
  access_denied: {
    title: (phone: string) => `Meta deniega el acceso a ${phone}`,
    line: "Los envíos fallan con #131005 (Access denied) y no parece la restricción de 24 horas de la app WhatsApp Business. Suele ser que el método de pago de la cuenta sigue ligado a un proveedor anterior.",
    action: "Ver mensajes fallidos",
  },
  webhook_failing: {
    title: "Tu herramienta no recibe los mensajes",
    line: (phone: string) =>
      `Tu URL de reenvío sigue rechazando lo que Eccos le envía de ${phone}. Los mensajes quedan guardados y puedes volver a reenviarlos cuando responda.`,
    action: "Ver reenvíos fallidos",
  },
  waba_disconnected: {
    title: (phone: string) => `${phone} está desconectado`,
    line: "Eccos ya no envía ni recibe con este número. Vuelve a conectarlo para seguir.",
    coexistenceLine:
      "Este número ha salido de la API de WhatsApp Cloud, probablemente porque la app WhatsApp Business lleva días sin abrirse. Abre la app WhatsApp Business o vuelve a conectar el número para seguir.",
    action: "Abrir Números",
  },
  connect_failed: {
    title: "Conectar tu número ha fallado dos veces",
    line: (code: string | null) =>
      `Meta paró los dos últimos intentos${code ? ` (#${code})` : ""}. Vuelve a intentarlo desde Números: si Meta muestra el error, Eccos te dice cómo arreglarlo.`,
    action: "Abrir Números",
  },
  label: "Avisos",
  dismiss: "Descartar",
};
