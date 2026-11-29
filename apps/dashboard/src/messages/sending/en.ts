/** The pieces Broadcasts and Scheduled sends share: the API door of a first-run block and the cancel dialog's shell. */
export const en = {
  door: {
    label: "From your own system",
    show: "Show the full request",
    hide: "Hide the full request",
    copyCurl: "Copy as curl",
    createKey: "Create an API key",
    askAdmin: "Ask an admin of this workspace for an API key.",
    fullRequest: "The full request",
  },
  example: "Example",
  copyLabels: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
  couldNotCancel: "Could not cancel",
};

export type SendingCopy = typeof en;
