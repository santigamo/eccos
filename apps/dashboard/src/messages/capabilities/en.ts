/** A number's capabilities: its status tag, the Receive · Send · History line, the bulk gate and Meta's fixes. */
export const en = {
  tags: {
    ready: "active",
    pending: "pending",
    failed: "failed",
    disconnected: "disconnected",
    send_unverified: "sending not verified",
    send_blocked: "send blocked",
  },
  suspect: "Meta refused the history import (#10). Test sending before relying on it.",
  blockLine: {
    credit_line: "A previous provider's credit line is still attached in Meta.",
    payment: "Meta found a problem with this account's payment method.",
    restricted: "Meta restricted this WhatsApp account.",
  },
  fix: {
    payment: {
      title: "Meta won't charge this account",
      steps: [
        "Business Settings → Billing and payments → Accounts → your WhatsApp account",
        "Payment methods → add a valid card, or fix the one that failed",
      ],
      link: "Open Meta billing",
    },
    restricted: {
      title: "Meta restricted this number",
      steps: ["WhatsApp Manager → Account quality", "Read the restriction, and request a review if it is wrong"],
      link: "Open WhatsApp Manager",
    },
    credit_line: {
      title: "Meta won't let this number send yet",
      steps: [
        "Business Settings → Billing and payments → Accounts → your WhatsApp account",
        "Payment methods → Set as default on your card",
        "If the old provider's line isn't shown as removed, ask them to revoke it",
      ],
      link: "Open Meta billing",
    },
  },
  /** Beside a billing fix, once Meta has said which business portfolio owns the account. */
  owner: (name: string | null, id: string) =>
    `Fix the billing in the portfolio ${name ? `${name} (ID ${id})` : `with ID ${id}`}, the one that owns this WhatsApp account.`,
  marks: {
    receive: "Receive",
    send: "Send",
    history: {
      imported: "History",
      partial: "History partly imported",
      pending: "History",
      not_imported: "History not imported",
      not_applicable: "No history to import",
    },
    /** Read after each mark by a screen reader. */
    words: { yes: "verified", open: "not verified yet", no: "blocked" },
  },
  bulkRefusal: {
    send_not_verified: "Test sending first: this number hasn't delivered a message yet.",
    send_blocked: "Meta is refusing sends from this number. Fix it on Numbers.",
  },
  bulkBanner: {
    blockedTitle: "Meta is refusing sends from this number",
    howToFix: "How to fix",
    broadcastTitle: "Test sending before your first broadcast",
    scheduledTitle: "Test sending before you schedule",
    line: "Single replies from the inbox and the API keep working.",
    testSending: "Test sending",
  },
  held: {
    send_not_verified: "Goes out once sending is verified, or expires.",
    send_blocked: "Goes out once Meta lets this number send, or expires.",
  },
  stalled: {
    arrival: "No message with the code has arrived yet.",
    delivery: "Meta hasn't confirmed delivery yet.",
  },
};

export type CapabilityCopy = typeof en;
