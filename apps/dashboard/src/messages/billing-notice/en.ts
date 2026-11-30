import { plural } from "../../i18n/format";

/** What a closed or paused workspace is told about its subscription, wherever the notice shows. */
export const en = {
  closed: "This workspace cannot add new numbers.",
  closedMember: "Adding a new number needs an active subscription. Ask an owner or admin of this workspace to start it.",
  closedPrice: (euros: number, numbers: number) =>
    `Adding a new number needs an active subscription: ${euros} € per month + VAT for ${plural("en", numbers, { one: `${numbers} number`, other: `${numbers} numbers` })}. The price follows the numbers you connect.`,
  reconnect: (billing: boolean, canSend: boolean) =>
    `${billing ? "Without one, " : ""}Meta's flow ends with the new number left out. Numbers already connected ${canSend ? "keep working and can be reconnected." : "can be reconnected; they keep receiving but cannot send."}`,
  paused: "Sending and forwarding are paused.",
  storedUnknown: "Incoming messages are stored safely.",
  stored: (messages: number) =>
    plural("en", messages, {
      one: `${messages} incoming message is stored safely.`,
      other: `${messages} incoming messages are stored safely.`,
    }),
  subscribeToResume: "Subscribe to resume.",
  askToSubscribe: "Ask an owner or admin of this workspace to subscribe.",
  manage: "Manage billing",
  start: "Start subscription",
  gateTitle: "Subscription",
  noPerMessage: " Eccos does not charge per message.",
  comeBack: " Once it is active, come back here to connect your number.",
};

export type BillingNoticeCopy = typeof en;
