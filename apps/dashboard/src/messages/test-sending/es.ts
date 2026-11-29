import type { TestSendingCopy } from "./en";

export const es: TestSendingCopy = {
  title: "Probar envío",
  description: "Un mensaje desde otro teléfono y una respuesta desde Eccos.",
  inConversations: { before: "¿Ya te escriben clientes? Responde a uno en", link: "Conversaciones", after: "y listo." },
  write: {
    send: "Desde otro teléfono, envía",
    to: "a",
    note: "Usa un teléfono personal, no el que tiene la app Business.",
    receivedFrom: (number: string) => `Recibido de ${number}`,
    copyMessage: "Copiar mensaje",
    copyNumber: "Copiar número",
    qrLabel: (number: string) => `Código QR que abre WhatsApp con el mensaje para ${number}`,
    scan: "O escanea este QR: WhatsApp se abre con el mensaje escrito.",
    waiting: "Esperando tu mensaje.",
  },
  reply: {
    text: "Envía la respuesta desde Eccos",
    note: "También aparece en la app Business. Es normal.",
    action: "Enviar respuesta",
    failed: "No hemos podido enviar la respuesta. Vuelve a intentarlo en un momento.",
  },
  delivered: {
    text: "Meta lo entrega",
    note: "Esperamos a que se entregue, no solo a que se envíe.",
    waiting: "Esperando la confirmación de entrega de Meta.",
    refused: (reason: string | null) => `Meta no entregó la respuesta${reason ? `: ${reason}` : ""}.`,
  },
  onePhone: "¿Solo tienes un teléfono? Sáltate esto: tu primer mensaje entregado lo verifica.",
  tryAgain: "Volver a intentarlo",
  verified: {
    kicker: "Envío verificado",
    title: "Tu número puede enviar y recibir",
    line: "Meta entregó la respuesta, así que este número puede enviar de forma masiva.",
    broadcast: "Crear una difusión",
    done: "Hecho",
  },
  blocked: {
    kicker: "Envío bloqueado",
    metaError: (code: string) => `Error de Meta ${code}`,
    fixInMeta: "Arréglalo en Meta",
    retest: "Ya lo he arreglado, probar otra vez",
    guide: "Guía",
  },
};
