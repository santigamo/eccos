import { plural } from "../../i18n/format";
import type { BillingNoticeCopy } from "./en";

export const pt: BillingNoticeCopy = {
  closed: "Este espaço de trabalho não pode adicionar números novos.",
  closedMember: "Para adicionar um número novo é preciso uma assinatura ativa. Peça a um proprietário ou admin deste espaço de trabalho que a ative.",
  closedPrice: (euros: number, numbers: number) =>
    `Para adicionar um número novo é preciso uma assinatura ativa: ${euros} € por mês + IVA por ${plural("pt", numbers, { one: `${numbers} número`, other: `${numbers} números` })}. O preço acompanha os números que você conectar.`,
  reconnect: (billing: boolean, canSend: boolean) =>
    `${billing ? "Sem ela, " : ""}o fluxo da Meta termina deixando o número novo de fora. Os números já conectados ${canSend ? "continuam funcionando e podem ser reconectados." : "podem ser reconectados; continuam recebendo, mas não podem enviar."}`,
  paused: "O envio e o encaminhamento estão pausados.",
  storedUnknown: "As mensagens recebidas ficam guardadas com segurança.",
  stored: (messages: number) =>
    plural("pt", messages, {
      one: `${messages} mensagem recebida está guardada com segurança.`,
      other: `${messages} mensagens recebidas estão guardadas com segurança.`,
    }),
  subscribeToResume: "Assine para retomar.",
  askToSubscribe: "Peça a um proprietário ou admin deste espaço de trabalho que assine.",
  manage: "Gerenciar cobrança",
  start: "Iniciar assinatura",
  gateTitle: "Assinatura",
  noPerMessage: " O Eccos não cobra por mensagem.",
  comeBack: " Quando ela estiver ativa, volte aqui para conectar seu número.",
};
