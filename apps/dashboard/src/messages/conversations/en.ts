import { plural } from "../../i18n/format";

/** The Conversations page: the list, the thread, the reply box and the template sheet it opens. */
export const en = {
  page: {
    title: "Conversations",
    kicker: "Inbox",
    searchLabel: "Search conversations",
    searchPlaceholder: "Search name or number",
    searchFailed: "Search did not load. Try again.",
    refreshFailed: (reason: string) => `Could not refresh (${reason}). Showing what loaded before.`,
    noneOpenLabel: "NO CONVERSATION OPEN",
    noneOpen: "Choose a conversation to read its messages.",
    markUnreadFailed: "Could not mark the conversation unread.",
  },

  list: {
    aria: "Conversations",
    skip: "Skip to the open conversation",
    loadingOlder: "Loading older conversations",
    loading: "Loading…",
    noMatchesLabel: "NO MATCHES",
    noMatches: (query: string) => `No conversation matches "${query}".`,
    emptyLabel: "NO CONVERSATIONS YET",
    empty: "Customers who message this number, and the replies sent to them, will appear here.",
    olderFailed: "Older conversations did not load.",
    tryAgain: "Try again",
    unread: (count: number) => ` ${plural("en", count, { one: "unread message", other: "unread messages" })}`,
    markedUnread: "Marked unread",
    messages: (count: number) => ` ${plural("en", count, { one: "message", other: "messages" })}`,
  },

  thread: {
    aria: (title: string) => `Conversation with ${title}`,
    back: "← Conversations",
    markUnread: "Mark unread",
    noMessagesLabel: "NO MESSAGES",
    noMessages: "Nothing in this conversation is in the retained history.",
    loadOlder: "← Load older",
    loadFailed: "Messages did not load. Try again.",
    messages: "Messages",
    newConversation: "New conversation",
    edited: "Edited",
    imported: "Imported history",
    reactions: "Reactions",
    openTemplates: "Open Templates",
  },

  /** What a message without text is called, in the list and the thread alike. */
  types: {
    image: "Photo",
    sticker: "Sticker",
    audio: "Audio message",
    video: "Video",
    document: "Document",
    location: "Location",
    contacts: "Contact",
    reaction: "Reaction",
    edit: "Edited message",
    revoke: "Message deleted",
    unsupported: "Unsupported message",
    media_placeholder: "Media not available",
    template: "Template",
  } as Record<string, string>,
  senders: {
    customer: "Customer",
    you: "You",
    viaEccos: "Sent via Eccos",
    fromApp: "Sent from the WhatsApp Business app",
  },
  youPrefix: (body: string) => `You: ${body}`,
  originalNotLoaded: "Original message not loaded",
  templateNamed: (name: string) => `Template: ${name}`,
  unnamedContact: "Unnamed contact",

  dates: {
    today: "Today",
    yesterday: "Yesterday",
    /** "3 Oct 2026": a UTC day, so the dividers and the timestamps under each message agree. */
    day: (at: number) =>
      new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
  },
  relative: {
    now: "just now",
    minutes: (n: number) => `${n} min ago`,
    hours: (n: number) => `${n} h ago`,
    days: (n: number) => `${n} d ago`,
  },
  window: {
    closed: "Window closed: templates only",
    open: (remaining: string) => `Window open, ${remaining} left`,
    hours: (n: number) => `${n} h`,
    minutes: (n: number) => `${n} min`,
  },

  body: {
    deleted: "Message deleted",
    documentFallback: "Document",
    documentMayBeGone: "May be unavailable: not downloaded yet, or expired.",
    location: "Location",
    openInMaps: "Open in maps",
    reacted: (emoji: string) => `Reacted ${emoji} to a message`,
    removedReaction: "Removed a reaction",
    editedMessage: "Edited message",
    unsupported: "Unsupported message",
    errorCode: (code: string) => `Error code ${code}`,
    template: "Template",
    filledNone: "This send filled no parameters.",
    cannotRead: "The console cannot read what this template message carried.",
    audio: "Audio message",
    video: "Video message",
    sticker: "Sticker",
    openImage: "Open image",
    attachment: "Attachment from this conversation",
    mediaUnavailable: "Media not available",
    mediaWhy: "Not downloaded yet, or expired.",
    download: "Download",
  },

  actions: {
    reply: "Reply",
    react: "React",
    reactWith: (emoji: string) => `React with ${emoji}`,
  },

  composer: {
    cancelReply: "Cancel reply",
    reply: "Reply",
    placeholder: "Write a reply",
    send: "Send",
    sending: "Sending…",
    templateOnly:
      "Free text needs a message from the customer in the last 24 hours. Send an approved template to reach them.",
    sendTemplate: "Send a template",
  },

  sendTemplate: {
    title: "Send a template",
    empty: "Only an approved template can reach a customer outside the window. Approved templates appear here.",
    send: "Send",
  },

  newConversation: {
    button: "New conversation",
    description: "WhatsApp only lets a business start a conversation with an approved template.",
  },
};

export type ConversationsCopy = typeof en;
