/** /api-keys: creating, listing and revoking account API keys. */
export const en = {
  page: { title: "API keys", kicker: "Integration" },

  adminOnly: {
    title: "Owner or admin only",
    detail: "An owner or admin of this workspace creates and revokes its API keys. Ask one of them for a key.",
  },

  keys: {
    title: "Keys",
    description: "Keys let your server send messages and export data through the Eccos API on behalf of this workspace.",
    label: "Label",
    placeholder: "e.g. production server",
    create: "Create key",
    creating: "Creating…",
  },

  send: {
    title: "Send a message",
    description:
      "Your server sends with a key in the Authorization header. The example uses this workspace's WhatsApp account, and a new key once you create one.",
    guide: "Read the API guide",
  },

  issued: {
    title: "New key",
    warning:
      "Copy it now. You won't see this key again: Eccos stores only its hash. The send example below carries it until you press Done.",
    done: "Done",
  },

  table: {
    empty: "No keys yet",
    emptyBody: "Keys you create appear here. Your server needs one to send through the API; Conversations in this console works without it.",
    key: "Key",
    created: "Created",
    actions: "Actions",
    unlabelled: "Unlabelled",
    revoke: "Revoke",
    revoked: "Revoked",
  },

  revoke: {
    title: "Revoke this key?",
    body: "Requests using it are refused from now on. This cannot be undone.",
    alreadyRevoked: "This key is already revoked. Reload the page to see its state.",
    cancel: "Cancel",
    confirm: "Revoke key",
    revoking: "Revoking…",
  },

  copy: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
};

export type ApiKeysCopy = typeof en;
