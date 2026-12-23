/** The proactive alert banners: what Eccos noticed about a number before the customer did. */
export const en = {
  /** What a number is called when the alert has none. */
  yourNumber: "your number",
  send_blocked: {
    title: (phone: string) => `Meta is refusing messages from ${phone}`,
    action: "How to fix it",
  },
  access_denied: {
    title: (phone: string) => `Meta denies access to ${phone}`,
    line: "Sends fail with #131005 (Access denied), and it does not look like the WhatsApp Business app's 24-hour restriction. Often the account's payment method is still tied to a previous provider.",
    action: "See failed messages",
  },
  webhook_failing: {
    title: "Your tool is not receiving messages",
    line: (phone: string) =>
      `Your forwarding URL keeps refusing what Eccos sends it for ${phone}. Messages are stored, and you can forward them again once it answers.`,
    action: "See failed deliveries",
  },
  waba_disconnected: {
    title: (phone: string) => `${phone} is disconnected`,
    line: "Eccos no longer sends or receives for this number. Reconnect it to resume.",
    coexistenceLine:
      "This number dropped off the WhatsApp Cloud API, likely because the WhatsApp Business app went unopened. Open the WhatsApp Business app or reconnect the number to resume.",
    action: "Open Numbers",
  },
  connect_failed: {
    title: "Connecting your number failed twice",
    line: (code: string | null) =>
      `Meta stopped the last two attempts${code ? ` (#${code})` : ""}. Try again from Numbers: if Meta shows the error, Eccos shows how to fix it.`,
    action: "Open Numbers",
  },
  /** Names the stack of alerts for screen readers. */
  label: "Alerts",
  dismiss: "Dismiss",
};

export type AlertsCopy = typeof en;
