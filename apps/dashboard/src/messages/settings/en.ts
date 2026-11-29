import { plural } from "../../i18n/format";

/** /settings: the workspace and conversation history panels (two-factor lives in messages/two-factor). */
export const en = {
  page: { title: "Settings", kicker: "Configuration" },

  adminOnly: {
    title: "Managed by an owner or admin",
    detail: (billing: boolean) =>
      `An owner or admin of this workspace manages ${billing ? "billing and conversation history" : "conversation history"}.`,
  },

  workspace: {
    title: "Workspace",
    description: "Your numbers, keys and logs belong to this workspace. Support asks for its account ID.",
    name: "Name",
    rename: "Rename",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    accountId: "Account ID",
    yourRole: "Your role",
    renameRetry: "Could not rename the workspace right now. Please try again.",
    copy: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
  },

  retention: {
    title: "Conversation history",
    description:
      "How long Eccos keeps conversations and contacts. The short buffer used for forwarding is separate and is not affected.",
    label: "Keep conversations",
    forever: "Keep forever",
    afterDays: (days: number) => `Delete after ${plural("en", days, { one: `${days} day`, other: `${days} days` })}`,
    olderDeleted: "Older conversations and contacts are deleted for every number in this workspace.",
    save: "Save",
    saving: "Saving…",
  },
};

export type SettingsCopy = typeof en;
