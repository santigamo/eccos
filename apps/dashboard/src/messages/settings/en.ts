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
    afterYears: (years: number) => `Delete after ${plural("en", years, { one: `${years} year`, other: `${years} years` })}`,
    olderDeleted: "Older conversations and contacts are deleted for every number in this workspace.",
    save: "Save",
    saving: "Saving…",
    inactive: "This setting has no effect while the workspace is relay-only: there are no conversations to keep.",
  },

  storage: {
    title: "Message storage",
    description: "Whether Eccos keeps your conversations, or only forwards messages to your webhook.",
    mode: "Mode",
    modes: { full: "Keeps conversations", relay: "Relay only" },
    detail: {
      full: "Conversations, contacts and files are kept in Eccos.",
      relay:
        "Messages are forwarded to your webhook, and Eccos keeps no conversations, contacts or files. It does keep each message's ID, type, status, times and error codes.",
    },
    purging: "Deletion under way: Eccos is deleting what it kept before. This page updates when it is done.",
    purgeBackground: "Eccos is still deleting what it kept before. It can take a while, but it goes on in the background: you do not have to stay on this page.",
    purgeUnread: "Could not check whether the deletion has finished. If it has not, it goes on in the background.",
    checkAgain: "Check again",
    purged: "What Eccos kept before is deleted.",
    ownerOnly: "Only an owner of this workspace can change this.",
    turnOn: "Turn on relay only",
    turnOff: "Keep conversations again",
    unreadable: "Could not read the storage mode.",
    retry: "Try again",
    cancel: "Cancel",
    failed: "Could not confirm the change. Please try again.",
    on: {
      title: "Turn on relay only?",
      deleted: "Conversations, contacts, photos, voice notes and files kept in Eccos are deleted for good.",
      stops: (scheduled: number, running: number) =>
        `${plural("en", scheduled, { one: `${scheduled} pending scheduled send is cancelled`, other: `${scheduled} pending scheduled sends are cancelled` })} and ${plural("en", running, { one: `${running} running broadcast stops`, other: `${running} running broadcasts stop` })}.`,
      meanwhile: "While it is on, there are no conversations, scheduled sends or broadcasts in Eccos.",
      still: "Messages still reach your webhook, and you can still send.",
      stillSends: "You can still send.",
      reconnect: "Your numbers do not have to reconnect.",
      noWebhook:
        "Not every number has a webhook. Messages to one without it would be kept nowhere: undelivered ones are dropped about 72 hours after they arrive.",
      checking: "Checking what would stop…",
      checkFailed: "Could not check what would stop.",
      confirm: "Delete and turn on",
      saving: "Turning on…",
    },
    off: {
      title: "Keep conversations again?",
      stores: "Eccos stores conversations again from this moment.",
      gone: "Nothing deleted comes back, the history imported from the WhatsApp Business app included.",
      confirm: "Keep conversations",
      saving: "Turning off…",
    },
  },

  /** What a screen says while the workspace is relay-only, one sentence each. */
  relay: {
    label: "RELAY ONLY",
    link: "Change it in Settings",
    screens: {
      conversations: "This workspace keeps no message content, so there are no conversations or contacts here.",
      events: "This workspace keeps no message content, so events show their type, times, IDs and error codes.",
      messages: "This workspace keeps no message content, so messages show their status, times, IDs and error codes.",
      deliveries:
        "This workspace keeps no message content: a batch's content is removed once your server accepts it, or about 72 hours after it arrives.",
      scheduled: "This workspace keeps no message content, so nothing can be scheduled.",
      broadcasts: "This workspace keeps no message content, so it cannot send broadcasts.",
      test: "This workspace keeps no message content, so this test cannot tell when your message arrives.",
      send: "This workspace keeps no message content, so this test can only follow the message you send from here.",
    },
  },
};

export type SettingsCopy = typeof en;
