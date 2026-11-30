/** The Test sending sheet on /numbers and the result it ends on. */
export const en = {
  title: "Test sending",
  description: "One message from another phone, one reply from Eccos.",
  inConversations: { before: "Customers writing already? Reply to one in", link: "Conversations", after: "and you're done." },
  write: {
    send: "From another phone, send",
    to: "to",
    note: "Use a personal phone, not the one with the Business app.",
    receivedFrom: (number: string) => `Received from ${number}`,
    copyMessage: "Copy message",
    copyNumber: "Copy number",
    qrLabel: (number: string) => `QR code that opens WhatsApp with the message to ${number}`,
    scan: "Or scan this QR: WhatsApp opens with it typed.",
    waiting: "Waiting for your message.",
  },
  reply: {
    text: "Send the reply from Eccos",
    note: "It also shows in the Business app. That is expected.",
    action: "Send reply",
    failed: "We couldn't send the reply. Try again in a moment.",
  },
  delivered: {
    text: "Meta delivers it",
    note: "We wait for delivered, not just sent.",
    waiting: "Waiting for Meta's delivered receipt.",
    refused: (reason: string | null) => `Meta did not deliver the reply${reason ? `: ${reason}` : ""}.`,
  },
  onePhone: "Only one phone? Skip this: your first delivered message verifies it.",
  tryAgain: "Try again",
  verified: {
    kicker: "Sending verified",
    title: "Your number can send and receive",
    line: "Meta delivered the reply, so this number can send in bulk.",
    broadcast: "Create a broadcast",
    done: "Done",
  },
  blocked: {
    kicker: "Send blocked",
    metaError: (code: string) => `Meta error ${code}`,
    fixInMeta: "Fix it in Meta",
    retest: "I fixed it, test again",
    guide: "Guide",
  },
};

export type TestSendingCopy = typeof en;
