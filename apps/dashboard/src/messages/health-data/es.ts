import type { HealthDataCopy } from "./en";

export const es: HealthDataCopy = {
  title: "Datos de salud",
  question: "¿Este espacio de trabajo trata datos de salud de forma habitual?",
  notRegular: "Un mensaje suelto que alguien te envía por su cuenta no cuenta como habitual.",

  notice: {
    reason: "Uno de tus números está en la categoría de salud de WhatsApp.",
    action: "Responder en Ajustes",
    dismiss: "Descartar",
  },

  panel: {
    description: "Indica a Eccos si tratas datos de salud de forma habitual, como una clínica. Limita cuánto tiempo se guardan las conversaciones.",
    unanswered: "Sin responder",
    yes: "Sí",
    no: "No",
    answeredOn: (date: string) => `Respondido el ${date}.`,
    whileYes: "Las conversaciones se guardan 90 días como máximo. Cambiar a no quita ese límite y deja el plazo del historial como está.",
    ownerOnly: "Solo un propietario de este espacio de trabajo puede responder.",
    answerYes: "Sí, de forma habitual",
    answerNo: "No",
    changeToYes: "Cambiar a sí",
    changeToNo: "Cambiar a no",
    saving: "Guardando…",
    failed: "No se ha podido confirmar la respuesta. Inténtalo de nuevo.",
  },

  dialog: {
    title: "Este espacio de trabajo trata datos de salud de forma habitual",
    limit: "Eccos guardará sus conversaciones 90 días como máximo.",
    twoFactor: "Pide a todos los miembros que activen la verificación en dos pasos. En Ajustes verás a quién le falta.",
    disclaimer: "Eccos no está diseñado ni certificado para datos de salud; consúltalo con tu asesor.",
    recommended: (window: string) => `${window} (recomendado)`,
    forGood: "Se borran para siempre.",
    cancel: "Cancelar",
    confirm: "Responder que sí",
    confirmDelete: "Responder que sí y borrar el historial anterior",
  },

  members: {
    title: "Miembros sin verificación en dos pasos",
    none: "Todos los miembros tienen activada la verificación en dos pasos.",
    unreadable: "No se ha podido leer qué miembros tienen la verificación en dos pasos.",
  },

  limit: {
    window: "Este espacio de trabajo trata datos de salud, así que las conversaciones se guardan 90 días como máximo.",
    answer: "Ahora las conversaciones se guardan más de 90 días. Elige un plazo y responde de nuevo.",
    storage:
      "Este espacio de trabajo trata datos de salud, así que las conversaciones se guardan 90 días como máximo. Elige antes un plazo de 90 días o menos en Historial de conversaciones.",
  },
};
