import { plural } from "../../i18n/format";
import type { BillingNoticeCopy } from "./en";

export const es: BillingNoticeCopy = {
  closed: "Este espacio de trabajo no puede añadir números nuevos.",
  closedMember: "Para añadir un número nuevo hace falta una suscripción activa. Pide a un propietario o admin de este espacio de trabajo que la active.",
  closedPrice: (euros: number, numbers: number) =>
    `Para añadir un número nuevo hace falta una suscripción activa: ${euros} € al mes + IVA por ${plural("es", numbers, { one: `${numbers} número`, other: `${numbers} números` })}. El precio sigue a los números que conectes.`,
  reconnect: (billing: boolean, canSend: boolean) =>
    `${billing ? "Sin ella, " : ""}el proceso de Meta termina dejando fuera el número nuevo. Los números ya conectados ${canSend ? "siguen funcionando y se pueden reconectar." : "se pueden reconectar; siguen recibiendo, pero no pueden enviar."}`,
  paused: "El envío y el reenvío están en pausa.",
  storedUnknown: "Los mensajes entrantes se guardan de forma segura.",
  stored: (messages: number) =>
    plural("es", messages, {
      one: `${messages} mensaje entrante está guardado de forma segura.`,
      other: `${messages} mensajes entrantes están guardados de forma segura.`,
    }),
  subscribeToResume: "Suscríbete para reanudarlos.",
  askToSubscribe: "Pide a un propietario o admin de este espacio de trabajo que se suscriba.",
  manage: "Gestionar facturación",
  start: "Empezar suscripción",
  gateTitle: "Suscripción",
  noPerMessage: " Eccos no cobra por mensaje.",
  comeBack: " Cuando esté activa, vuelve aquí para conectar tu número.",
};
