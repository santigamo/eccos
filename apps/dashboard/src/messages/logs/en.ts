import { plural } from "../../i18n/format";

/** One event kind in a count: the word for one, and the word for several (the same for kinds that never take a plural). */
type Kind = { one: string; other: string };
const status = (word: string): Kind => ({ one: word, other: word });

/**
 * The three logs (Messages, Events, the forwarding queue), their inspection
 * sheets, the cursor pager, the live controls and the Retry failed sheet.
 * Timestamps read in the viewer's zone and language; the exact UTC instant is on hover.
 */
export const en = {
  kicker: "Logs",
  noMatches: "NO MATCHES",
  clearFilters: "Clear filters",
  notFound: "NOT FOUND",
  readingRow: "Loading…",

  pager: {
    label: "Pagination",
    latest: "Latest",
    previous: "← Previous",
    next: "Next →",
    page: (n: number) => `Page ${n}`,
  },

  refresh: {
    refresh: "Refresh",
    liveOn: "Live on",
    liveOff: "Live off",
    updating: "Updating every 5 seconds",
    update: "Update every 5 seconds",
  },

  search: {
    label: "Search by phone number",
    placeholder: "Search by number",
    invalid: "Type at least 3 digits, or a BSUID.",
    clear: "Clear the number",
    showing: "Numbers containing",
    showingOne: "Showing",
    filterBy: (number: string) => `Show only ${number}`,
    openConversations: "Open the conversations →",
    openConversation: "Open the conversation →",
    noMatches: "No stored number contains these digits.",
    noMatchesOne: "Nothing for this BSUID in the stored history.",
  },

  /** What an event kind is called, in a cell and in a count. Keyed by the kind Meta's callback carries. */
  kinds: {
    reply: { one: "reply", other: "replies" },
    echo: { one: "echo", other: "echoes" },
    message: { one: "message", other: "messages" },
    message_echo: { one: "message_echo", other: "message echoes" },
    sent: status("sent"),
    delivered: status("delivered"),
    read: status("read"),
    failed: status("failed"),
    scheduled_failed: status("scheduled_failed"),
  } as Record<string, Kind>,

  /** The forwarding states a filter offers; the values in the URL stay the database's. */
  states: { waiting: "waiting", forwarded: "forwarded", failed: "failed" },

  messages: {
    title: "Messages",
    columns: { failedAt: "Failed", created: "Created", to: "To", message: "Message", meta: "Meta", trail: "Trail", error: "Error", phone: "Phone" },
    inspect: (id: number) => `Inspect message ${id}`,
    filterLabel: "Filter messages by what Meta answered",
    all: "all messages",
    noMatches: "No messages match this view.",
    emptyLabel: "NO MESSAGES YET",
    empty: "Messages sent through the gateway API or the Send test sheet will appear here.",
  },

  events: {
    title: "Events",
    columns: { received: "Received", kind: "Kind", party: "Party", detail: "Detail", forward: "Forward", phone: "Phone", actions: "Actions" },
    inspect: (id: number) => `Inspect event ${id}`,
    from: "from",
    to: "to",
    filterLabel: "Filter events by forwarding state",
    allForwards: "all forwards",
    byKind: "events by kind",
    total: (n: number) => plural("en", n, { one: "event", other: "events" }),
    noMatches: "No events match this view.",
    emptyLabel: "NO EVENTS YET",
    empty: "Replies from customers and Meta's status callbacks about your sends will appear here.",
  },

  deliveries: {
    title: "Forwarding queue",
    columns: {
      batch: "Batch",
      enqueued: "Enqueued",
      events: "Events",
      state: "State",
      attempts: "Attempts",
      when: "When",
      lastError: "Last error",
      phone: "Phone",
      action: "Action",
    },
    moment: { finished: "finished", next: "next", held: "held" },
    contentExpired: "content expired",
    contentNotKept: "content not kept",
    filterLabel: "Filter batches by forwarding state",
    allStates: "all states",
    retryFailed: "Retry failed…",
    noMatches: "No batches match this view.",
    emptyLabel: "NO BATCHES YET",
    empty: "Batches forwarded to your server will appear here.",
  },

  /** Retry on a batch, in the grid and in the sheets. */
  retry: {
    action: "Retry",
    batch: (id: number | string) => `Retry batch ${id}`,
    notKept: "Its content is no longer kept, so it cannot be sent again.",
  },

  /** The labels of the values a stored send carries, in the order Meta renders them. */
  slots: {
    header: (placeholder: string | number) => `Header {{${placeholder}}}`,
    headerMedia: "Header",
    button: (position: number, url: boolean) => `Button ${position}${url ? " URL" : ""}`,
    link: "Link",
    mediaId: "Media id",
    filename: "Filename",
  },

  eventSheet: {
    title: (kind: string, id: number) => `${kind} · event #${id}`,
    titleEmpty: "Event",
    notFound: "This event is not in this account's stored history.",
    facts: "Facts",
    happenedAt: "Happened at",
    received: "Received",
    kind: "Kind",
    from: "From",
    to: "To",
    bsuid: "BSUID",
    number: "Number",
    aboutMessageId: "About message id",
    messageId: "Message id",
    whatArrived: "What arrived",
    errorCode: "Error code",
    metaSays: "Meta says",
    noTextAbout: (kind: string) => `A ${kind} event carries no text — it reports on the message it names.`,
    noText: "This event carries no text. What your server got is below.",
    notKept: "Eccos did not keep what this event said. These are the details it has.",
    rawSummary: "Event JSON, exactly what your server got",
    keptSummary: "What Eccos keeps of this event",
    rawNote: (others: number) =>
      others > 0
        ? plural("en", others, {
            one: 'Sent inside {"events":[…]} with 1 other event.',
            other: `Sent inside {"events":[…]} with ${others} other events.`,
          })
        : 'Sent inside {"events":[…]} as the only event in its batch.',
    forwarding: "Forwarding",
    noBatch: "No forwarding batch is recorded for this event.",
    batch: "Batch",
    state: "State",
    attempts: "Attempts",
    attemptsOf: (spent: number, max: number) => `${spent} of ${max}`,
    moment: { finished: "Finished", next: "Next attempt", held: "Held since", unknown: "Finished at" },
    lastError: "Last error",
    message: "Message",
    openMessage: (ref: string) => `Open message ${ref}`,
    noMessage: { before: "No message in this workspace matches", after: "— it was sent from outside Eccos, or it is past its retention window." },
  },

  messageSheet: {
    title: "Message",
    notFound: "This message is not in this account's stored history.",
    facts: "Facts",
    to: "To",
    fromNumber: "From number",
    sentAt: "Sent at",
    metaMessageId: "Meta message id",
    metaStatus: "Meta status",
    error: "Error",
    rawErrorSummary: "Meta's error, exactly as stored",
    whatWasSent: "What was sent",
    expired: "The request body is past its retention window and has been removed.",
    notKept: "Eccos did not keep the recipient or the content of this message.",
    notJson: "The stored request is not JSON, so there is nothing to read out of it. It is below exactly as it was stored.",
    rawRequestSummary: "Request body, exactly as sent to Meta",
    template: "Template",
    language: "Language",
    noParameters: "This send filled no parameters — every word in it is the template's own copy.",
    noReading: (kind: string) => `The console has no reading for a ${kind} send. What went to Meta is below.`,
    openTemplate: (name: string) => `Open ${name} in Templates`,
    templateNote: "— the template as it stands now, not what this message carried.",
    trail: "Trail",
    trailRefused: "Meta refused this send, so it has no message id and no status callback can be about it.",
    trailEmpty: "Nothing has come back from Meta about this message yet.",
    openTemplates: "Open Templates",
  },

  retryFailed: {
    title: "Retry failed deliveries",
    introBefore: "Sends every failed delivery enqueued in this window again. Each keeps its",
    introAfter: ", so your server can drop repeats. Older events arrive late.",
    relayWindow: "This workspace keeps undelivered content for about 72 hours, so older deliveries cannot be sent again.",
    from: "From",
    to: "To",
    windowBefore: "Both are your local time, and the minute you pick is included, so this window covers",
    windowAfter: ".",
    range: (from: string, to: string) => `${from} to ${to}`,
    submit: "Retry failed deliveries",
    submitting: "Retrying…",
    chooseStart: "Choose the date and time the window starts.",
    chooseEnd: "Choose the date and time the window ends.",
    endAfterStart: "The window has to end after it starts.",
    checkWindow: "Check the window",
    requestFailed: "The request did not go through",
    queuedAgain: (n: number) => plural("en", n, { one: `${n} delivery queued again`, other: `${n} deliveries queued again` }),
    skipped: (n: number) =>
      plural("en", n, {
        one: `${n} could not be replayed: its content is past the retention window.`,
        other: `${n} could not be replayed: their content is past the retention window.`,
      }),
    nothingInWindow: "No failed deliveries were enqueued in this window.",
  },
};

export type LogsCopy = typeof en;
