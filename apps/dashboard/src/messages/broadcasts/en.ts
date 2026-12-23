import { formatNumber, plural } from "../../i18n/format";
import type { Locale } from "../../i18n/locales";

const n = (value: number) => formatNumber("en", value);

/** Broadcasts: the list, one broadcast, the compose and review page, and the readings of a recipient list. */
export const en = {
  locale: "en" as Locale,
  title: "Broadcasts",
  detailTitle: "Broadcast",
  kicker: "Sending",
  guide: "Bulk sending guide",
  newBroadcast: "New broadcast",
  back: "← Broadcasts",

  /** A state word on a tag: the broadcast's, or a recipient's. */
  states: {
    sending: "sending",
    completed: "completed",
    cancelled: "cancelled",
    halted: "halted",
    paused: "paused",
    queued: "queued",
    sent: "sent",
    failed: "failed",
    unknown: "unknown",
    unknownOutcome: "unknown outcome",
  },
  waiting: (count: number) => `${n(count)} waiting`,
  block: {
    paused: "Sending is paused for this workspace, so a broadcast cannot start.",
    setup: "Broadcasts start from the console once this workspace is subscribed.",
  },

  list: {
    columns: {
      broadcast: "Broadcast",
      created: "Created",
      state: "State",
      recipients: "Recipients",
      sent: "Sent",
      delivered: "Delivered",
      read: "Read",
      failed: "Failed",
      phone: "Phone",
    },
    unknownCount: (count: number) => `${n(count)} unknown`,
    intro: "One approved template to up to 10,000 people. Eccos paces the sends and reports every recipient here.",
    noMore: { label: "NO MORE BROADCASTS", description: "There are no older broadcasts.", back: "Back to the newest" },
    firstRun: {
      label: "No broadcasts yet",
      title: "Send one template to your whole list",
      lede: "Bring a list of up to 10,000 people and Eccos sends each one their own message: an offer, an order that is ready, a change in opening hours.",
      doorSentence: "Your system sends the template and the list in one request.",
      hint: "Paste a list or upload a CSV. You need a template Meta has approved.",
      fullRequest: "The full request · one recipient shown",
      footnote:
        "A broadcast starts as soon as Eccos accepts the request. You can cancel it here while it runs; messages already sent cannot be recalled.",
    },
    example: {
      listTitle: "Your list",
      listNote: "Your system sends the list in one request.",
      headers: ["phone", "name", "pickup"],
      rows: [
        ["+34 600 111 222", "Ana", "Friday"],
        ["+34 600 333 444", "Luis", "Saturday"],
      ],
      more: (count: number) => `… ${n(count)} more rows`,
      messageTitle: "One message per row",
      messageNote: "Each person gets the template with their own details.",
      business: "Your business",
      body: "Hi {{1}}, your order is ready. Pick it up on {{2}}.",
      values: { 1: "Ana", 2: "Friday" } as Record<number, string>,
      reportTitle: "The report",
      reportNote: "Who got it, who read it, and who failed and why.",
      report: [
        ["Recipients", n(2431)],
        ["Sent", n(1170)],
        ["Delivered", n(1102)],
      ] as [string, string][],
      reportRead: `${n(640)} read · ${n(1241)} queued ·`,
      reportFailed: `${n(20)} failed`,
    },
  },

  detail: {
    cancel: "Cancel broadcast",
    filterLabel: "Filter recipients by state",
    allRecipients: "all recipients",
    columns: { seq: "#", to: "To", state: "State", attempts: "Attempts", message: "Message", error: "Error" },
    recipients: "Recipients",
    first: "First",
    noMatches: { label: "NO MATCHES", description: "No recipients match this view.", clear: "Clear filter" },
    noRecipients: { label: "NO RECIPIENTS", description: "This broadcast holds no recipients." },
    notFound: {
      label: "BROADCAST NOT FOUND",
      description: "It may belong to another workspace, or have been removed by the content retention window.",
      back: "Back to broadcasts",
    },
    stopped: (reason: string | null) => `Stopped: ${reason ?? "the gateway stopped this broadcast"}`,
    pausedNote: (queued: number) =>
      `Sending is paused for this workspace. The ${n(queued)} queued recipients are waiting; nothing is lost. The broadcast goes on by itself once the subscription is active.`,
    totals: "Broadcast totals",
    countsAria: "recipients by status",
    recipientsKicker: "Recipients",
    noDuplicates: "no duplicates",
    duplicatesSkipped: (count: number) =>
      `${n(count)} ${plural("en", count, { one: "duplicate", other: "duplicates" })} skipped`,
    sentKicker: "Sent",
    sentCaption: "Eccos → Meta accepted",
    deliveredKicker: "Delivered",
    deliveredCaption: (read: number, failed: number) => `${n(read)} read · ${n(failed)} failed after sending`,
    created: "Created",
    paced: (perMinute: number) => `paced at up to ${n(perMinute)} a minute`,
    finished: "finished",
    phone: "phone",
    id: "id",
  },

  cancelDialog: {
    title: "Cancel this broadcast?",
    keep: "Keep sending",
    confirm: "Cancel broadcast",
    busy: "Cancelling…",
    confirmCopy: (queued: number, sending: number, sent: number) =>
      `${n(queued)} queued recipients will not be messaged.${sending > 0 ? ` The ${n(sending)} being sent now may still go out.` : ""} The ${n(sent)} already sent stay sent. A cancelled broadcast cannot be resumed.`,
    tooLate: "Too late to cancel",
    alreadyEnded: (state: string) => `It already ended: ${state}.`,
  },

  /** The compose page. */
  compose: {
    title: "New broadcast",
    reviewTitle: "Review broadcast",
    back: "Broadcasts",
    edit: "Edit",
    broadcastsLink: "Broadcasts ↗",
    preview: "Preview",
    business: "Your business",
    messageTitle: "Message",
    messageNote: "One approved template, sent to everyone on the list.",
    recipientsTitle: "Recipients",
    recipientsNote: (max: number) => `One row per person. Up to ${n(max)} rows.`,
    nothingSent: "Nothing is sent until you confirm on the next step.",
    cancel: "Cancel",
    review: "Review broadcast",
    templatesUnreadable: "Eccos could not read your templates from Meta. Reload the page to try again.",
    discard: {
      title: "Discard this broadcast?",
      submitting: "This broadcast is still being started. Leaving now abandons Eccos' answer; it may already be running.",
      idle: "Nothing has been sent. The list is not saved anywhere.",
    },
    started: (count: number) => `Broadcast started · ${n(count)} ${plural("en", count, { one: "recipient", other: "recipients" })}`,
    noTemplates: "A broadcast needs a template Meta has approved. You have none yet.",
    newTemplate: "New template",
    template: "Template",
    chooseTemplate: "Choose a template",
    notAvailable: "Not available here",
    openTemplate: "Open template ↗",
    onlyApproved: "Only templates Meta has approved are listed.",
    others: (count: number) => ` ${count} ${count === 1 ? "other is" : "others are"} in review or rejected.`,
    quality: (quality: string) =>
      `Meta rates this template's quality as ${quality}. Sending it to a list can get it paused, which stops the broadcast.`,
    from: "From",
    name: "Name",
    namePlaceholder: "Friday pickups",
    nameNote: "Optional. Only your team sees it.",
    header: {
      image: {
        label: "image header",
        aria: "image header link",
        note: "A public link to the image. Meta fetches it when each message is sent. Everyone gets the same one.",
      },
      video: {
        label: "video header",
        aria: "video header link",
        note: "A public link to the video. Meta fetches it when each message is sent. Everyone gets the same one.",
      },
      document: {
        label: "document header",
        aria: "document header link",
        note: "A public link to the document. Meta fetches it when each message is sent. Everyone gets the same one.",
      },
    },
    /** The sticky bar's reason or reading, first blocker first. */
    note: {
      noSender: "This WhatsApp Business Account has no phone number to send from yet.",
      chooseTemplateAndList: "Choose a template and add your list.",
      chooseTemplate: "Choose a template to continue.",
      addList: "Add your list to continue.",
      tooManyRows: (rows: number, max: number) =>
        `This list has ${n(rows)} rows. A broadcast holds up to ${n(max)}: split it into two.`,
      choosePhoneColumn: "Choose the column that holds the phone numbers.",
      chooseColumn: (label: string) => `Choose a column for ${label}.`,
      addHeaderLink: {
        image: "Add the link to the image for the header.",
        video: "Add the link to the video for the header.",
        document: "Add the link to the document for the header.",
      },
      nothingSendable: "No row in this list can be sent. Check the phone column.",
      tooLarge: "This list is too large to send as one broadcast. Split it into two.",
      willSend: (sendable: number, total: number, time: string) =>
        `${n(sendable)} of ${n(total)} rows will be sent, in about ${time}.`,
      tick: "Tick the consent box to send.",
    },
    minutes: (minutes: number) => `${minutes} min`,
    hoursMinutes: (hours: number, minutes: number) => `${hours} h${minutes ? ` ${minutes} min` : ""}`,
    actions: {
      send: (count: number) => `Send to ${n(count)} ${plural("en", count, { one: "recipient", other: "recipients" })}`,
      starting: "Starting…",
      test: "Send a test first",
    },
    rowNoun: "Row",
    recipientNoun: "Recipient",
    previewOf: (noun: string, index: number, total: number) => `Preview · ${noun} ${n(index)} of ${n(total)}`,
    previewBare: "Preview",
    step: {
      Row: { previous: "Previous row", next: "Next row" },
      Recipient: { previous: "Previous recipient", next: "Next recipient" },
    },
    to: "To",
  },

  /** A refused or unanswered start, in the operator's terms, and what they can do next. */
  failure: {
    nothingSent: "Nothing was sent.",
    invalidRecipients: (refused: number, capped: boolean) =>
      `Eccos refused ${capped ? "at least 100" : n(refused)} rows of this list. Nothing was sent.`,
    invalidRequest: "The broadcast could not be built. Nothing was sent.",
    accountSuspended: "Eccos suspended this workspace. Nothing was sent.",
    wabaSuspended: "Eccos suspended this WhatsApp Business account. Nothing was sent.",
    bulkPaused: (reason: string | null): string =>
      reason === "meta_368"
        ? "Meta temporarily blocked this account for a policy violation, so broadcasts are paused until Eccos support lifts the pause. Nothing was sent."
        : "Meta rates one of this account's numbers as low quality, so broadcasts are paused until it recovers. Messages to one person still go out. Nothing was sent.",
    relayOnly: "This workspace does not store message content, so it cannot send broadcasts. Nothing was sent.",
    subscriptionRequired: "Sending is paused for this workspace. Nothing was sent.",
    setupWindow: "Broadcasts start from the console once this workspace is subscribed. Nothing was sent.",
    noPhone: (sender: string) => `${sender} is no longer connected to this account. Nothing was sent.`,
    tooManyRunning: (max: number) =>
      `${n(max)} broadcasts are already running on this WhatsApp Business Account. Wait for one to finish, or cancel one. Your list is still here.`,
    tooLarge: "This list is too large to send as one broadcast. Split it into two.",
    templateNotApproved: (template: string, status: string | null) =>
      `${template} is no longer approved: Meta now lists it as ${status ?? "not approved"}. Nothing was sent.`,
    templateNotFound: (template: string) => `${template} no longer exists at Meta. Nothing was sent.`,
    templateUnsupported: (template: string) => `${template} has parts the console cannot send. Nothing was sent.`,
    parameterMismatch: "This template's variables changed since you opened this page. Nothing was sent.",
    keyReused:
      "This review was already used for a different broadcast. Check Broadcasts, then edit the list to start a new one.",
    templatesUnreachable: "Eccos could not check the template with Meta. Nothing was sent.",
    earlierAttempt: "An earlier attempt may have started. Check Broadcasts before sending again.",
    noAnswer: "No answer from Eccos. Trying again is safe: it will not start a second broadcast.",
    actions: {
      edit: "Back to edit",
      retry: "Try again",
      reload: "Reload the template",
      numbers: "Open Numbers",
      broadcasts: "View broadcasts ↗",
      template: "Open template ↗",
    },
  },

  /** The review page. */
  review: {
    summary: "Broadcast summary",
    recipients: "Recipients",
    ofRows: (total: number) => `of the ${n(total)} rows in your list`,
    skipped: "Skipped",
    everyRow: "every row will be sent",
    reasons: {
      duplicate: (count: number) => `${n(count)} ${plural("en", count, { one: "duplicate", other: "duplicates" })}`,
      invalid: (count: number) => `${n(count)} ${plural("en", count, { one: "invalid number", other: "invalid numbers" })}`,
      missing: (count: number) => `${n(count)} ${plural("en", count, { one: "missing value", other: "missing values" })}`,
      too_long: (count: number) => `${n(count)} ${plural("en", count, { one: "value too long", other: "values too long" })}`,
    },
    downloadCsv: "Download CSV",
    estimated: "Estimated time",
    pace: (perMinute: number, doneAt: string) =>
      `at ${n(perMinute)} a minute · done around ${doneAt}, later if Meta slows it down`,
    whatWillBeSent: "What will be sent",
    rows: { name: "Name", template: "Template", from: "From", starts: "Starts", values: "Values", limit: "Meta's limit", cost: "Cost" },
    asSoon: "As soon as you confirm",
    cannotRecall: "Sent messages cannot be recalled. You can cancel the rest while it runs.",
    tooManyRunning: (running: number) =>
      `${n(running)} broadcasts are already running on this WhatsApp Business Account, the most at once: this one is refused until one of them ends.`,
    cleaned: (count: number) =>
      `${n(count)} ${plural("en", count, { one: "cell has", other: "cells have" })} line breaks, tabs or long runs of spaces, which Meta refuses: they are sent as one space.`,
    limit: "Meta caps how many people a business can message in 24 hours. Past your limit it refuses the rest, and they show here as failed.",
    limitLink: "Check your limit in WhatsApp Manager",
    cost: "Eccos charges nothing per message. Meta bills each delivered message to your WhatsApp Business Account.",
    costLink: "Meta's pricing",
    consent: {
      title: "Consent",
      note: "Asked because this is a marketing template.",
      policy:
        "Meta allows marketing messages only to people who agreed to receive them. Blocks and reports lower this number's quality rating and can pause the template.",
      optOut: "Eccos keeps no opt-out list: remove anyone who asked you to stop before you send.",
      label: "Everyone on this list agreed to receive WhatsApp messages from us.",
    },
  },

  /** Reading a pasted or dropped list. */
  input: {
    paste: "Paste rows from Excel or Google Sheets, or type one phone number per line.",
    placeholder: "+34 600 111 222\tAna\tFriday\n+34 600 333 444\tLuis\tSaturday",
    chooseFile: "Choose a CSV file",
    orDrop: "or drop it on the box.",
    useRows: "Use these rows",
    example: "Download an example file for this template",
    staysHere: "Your list stays in this browser tab until you send it.",
    refusals: {
      spreadsheet:
        "This is a spreadsheet file, which the console cannot read. Copy the cells and paste them here, or export the sheet as CSV.",
      tooLarge: (megabytes: number) =>
        `This file is ${megabytes} MB. A list of 10,000 rows is usually under 1 MB. Check that it is the right file.`,
      tooManyRows: (rows: number, max: number) =>
        `This list has ${n(rows)} rows. A broadcast holds up to ${n(max)}. Split it into two files and send two broadcasts.`,
      unclosedQuote: (line: number) =>
        `A quote opened on line ${n(line)} runs past the end of its row, so rows would run together and one person could get another's details. Fix that line and try again.`,
      empty: "The console could not read any rows from this.",
    },
  },

  /** The mapped list: columns, decisions, and row checks. */
  mapping: {
    pastedList: "Pasted list",
    rowsColumns: (rows: number, columns: number) =>
      `${n(rows)} ${plural("en", rows, { one: "row", other: "rows" })} · ${n(columns)} ${plural("en", columns, { one: "column", other: "columns" })}`,
    header: "First row is a header",
    replace: "Replace",
    headings: ["The template needs", "Column in your list", "Row 1 reads"],
    phoneNumber: "Phone number",
    columnFor: (label: string) => `Column for ${label}`,
    empty: "(empty)",
    chooseColumn: "Choose a column",
    sameText: "Same text for everyone",
    example: (value: string) => `e.g. ${value}`,
    textFor: (label: string) => `Text for ${label}`,
    noCode: (count: number) => `${n(count)} ${plural("en", count, { one: "number has", other: "numbers have" })} no country code`,
    takes: (count: number, country: string) =>
      `${n(count)} ${plural("en", count, { one: "takes", other: "take" })} the code of ${country}; the rest are not valid ${country} numbers and are skipped. A wrong code messages a stranger abroad.`,
    chooseCountry: "Choose their country, or they are skipped. A wrong code messages a stranger abroad.",
    add: "Add",
    countryCode: "Country code",
    choose: "Choose",
    decimals: (count: number) =>
      `${n(count)} ${plural("en", count, { one: "number ends", other: "numbers end" })} in .00, which a spreadsheet adds to a number column: read without it. Format the column as text next time.`,
    emptyRows: (count: number) => `${n(count)} ${plural("en", count, { one: "row has", other: "rows have" })} no`,
    emptyNote: "Meta refuses a message with an empty value.",
    textForEmpty: (label: string) => `Text for an empty ${label}`,
    textPlaceholder: "Text",
    whenEmpty: (label: string) => `When ${label} is empty`,
    useText: "Use this text",
    skipRow: "Skip the row",
  },

  table: {
    all: "All",
    willSend: "Will send",
    skipped: "Skipped",
    rowsByState: "Rows by state",
    fifth: "More than a fifth of this list will not be sent. Check the phone column and the country code.",
    downloadSkipped: (count: number) =>
      `Download the ${n(count)} skipped ${plural("en", count, { one: "row", other: "rows" })} (CSV)`,
    row: "Row",
    to: "To",
    check: "Check",
    empty: "empty",
    inPreview: "In the preview",
    noRows: "No rows in this view.",
    range: (from: number, to: number, total: number) => `Rows ${n(from)}–${n(to)} of ${n(total)}. Click a row to see its message.`,
    previous: "Previous rows",
    next: "Next rows",
    previewRow: (row: number) => `Preview row ${row}`,
    tags: {
      duplicate: "duplicate",
      invalid: "invalid number",
      missing: "missing value",
      too_long: "too long",
    },
  },

  /** What each skipped row says about itself, and the skipped-rows file. */
  row: {
    missing: (label: string) => `no value for ${label}`,
    tooLongValue: "a value is over 1,024 characters",
    tooBig: "its values together are over 8 KB",
    duplicate: (row: number) => `same number as row ${row}`,
  },
  csv: { column: (index: number) => `column ${index}`, reason: "reason", missingValue: "missing value" },

  /** What is wrong with a phone cell. */
  phone: {
    problems: {
      excel: "Excel rewrote it",
      letters: "letters in the number",
      too_short: "too short",
      too_long: "too long",
      invalid: "not a valid number",
      no_phone: "no phone number",
      no_code: "no country code",
      ambiguous: "no country code",
    },
    excel: (raw: string) => `Excel turned this number into ${raw}. Format the column as text and export again.`,
    noPhone: "No phone number",
    notValidFor: (where: string) => `Not a valid ${where} number`,
    notAPhone: "Not a phone number",
    ambiguous: "No country code, and it reads as a number of another country too. Write it with its + code.",
    noCodeCountry: (country: string) => `No country code, and not a valid ${country} number`,
    noCodeNone: "No country code, and no country chosen for numbers without one",
  },

  /** A template variable that is a button's link. */
  buttonLink: (index: number) => `Button ${index} link`,
};

export type BroadcastsCopy = typeof en;
