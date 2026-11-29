/** The unlisted /numbers/attach-token page: attaching a WABA from a pasted Meta token. */
export const en = {
  page: { title: "Attach by token", kicker: "Connection" },

  panel: {
    title: "Attach by token",
    descriptionBefore:
      "For a token issued by this deployment's own Meta app — the Cloud API test number's token, or a system-user token from the same app. A managed workspace connects its own number with ",
    connectWithMeta: "Connect with Meta",
    descriptionAfter: " on the Numbers page.",
    token: "Meta access token",
    onlyThisApp: "This deployment's Meta app only · Test tokens expire in about a day",
    nothingStored: "Nothing is stored in this browser. When a test token expires, paste a fresh one here to renew it — the number stays attached.",
    attach: "Attach number",
    attaching: "Attaching…",
  },

  candidates: {
    intro: "This token reaches more than one WhatsApp Business Account. Nothing was attached — pick the one to connect.",
    noPhone: "No phone number",
  },

  question: {
    explain:
      "Meta accepted this token but did not say which WhatsApp Business Account it reaches — a system-user token usually does not. Nothing was attached. Enter the account's id if you know it, and Meta will be asked whether this token can read it.",
    label: "WhatsApp Business Account id",
    hint: "Shown under WhatsApp accounts in Business settings · Digits only",
  },
};

export type AttachTokenCopy = typeof en;
