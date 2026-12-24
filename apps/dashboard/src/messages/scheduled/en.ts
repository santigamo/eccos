import { formatNumber, plural } from "../../i18n/format";
import type { Locale } from "../../i18n/locales";

const n = (value: number) => formatNumber("en", value);

/** Scheduled sends: the list, its first-run block, the cancel dialog, and the "Schedule a send" sheet. */
export const en = {
  locale: "en" as Locale,
  title: "Scheduled sends",
  kicker: "Sending",
  guide: "Scheduled sends guide",

  /** A status word on a tab or a tag. */
  states: {
    pending: "pending",
    sending: "sending",
    sent: "sent",
    failed: "failed",
    unknown: "unknown",
    cancelled: "cancelled",
    held: "held",
  },
  tabsAria: "scheduled sends by status",
  intro:
    "One template to one person at a set time, under a key from your system. A pending send goes out at its time, or expires.",
  pausedNote: (pending: number) =>
    `Sending is paused for this workspace. The ${n(pending)} pending ${plural("en", pending, { one: "send waits", other: "sends wait" })}, and each one that has not gone out by its expiry is not sent.`,
  schedule: "Schedule a send",
  scheduledFor: (when: string) => `Scheduled for ${when}`,
  soonest: "Soonest",
  showPending: "Show pending",

  columns: {
    sendAt: "Send at",
    key: "Key",
    to: "To",
    template: "Template",
    attempts: "Attempts",
    outcome: "Outcome",
    phone: "Phone",
    actions: "Actions",
  },
  cancel: "Cancel",
  keyTitle: (created: string, updated: string) => `created ${created} · updated ${updated}`,
  expired: "expired",
  unknownOutcome: "unknown outcome",
  expires: (clock: string) => `expires ${clock}`,
  expiresOn: (day: string, clock: string) => `expires ${day}, ${clock}`,

  empty: {
    pending: { label: "NOTHING PENDING", description: "No sends are waiting to go out. The ones that ended are under the other tabs." },
    sending: { label: "NOTHING SENDING", description: "No send is going out right now." },
    sent: { label: "NONE SENT YET", description: "Sends that went out appear here." },
    failed: { label: "NO FAILED SENDS", description: "No scheduled send was refused by Meta or expired." },
    unknown: { label: "NO UNKNOWN OUTCOMES", description: "Every send that was attempted got an answer from Meta." },
    cancelled: { label: "NONE CANCELLED", description: "No scheduled send was cancelled." },
    noMatches: { label: "NO MATCHES", description: "No scheduled sends are left on this page.", back: "← back to the first page" },
  },

  firstRun: {
    label: "No scheduled sends yet",
    title: "Send a template at a time you choose",
    lede: "One approved template to one person at a set time: an appointment reminder, a renewal notice, a follow-up. Your booking system schedules it, moves it and cancels it; Eccos sends it on time.",
    hint: "No booking system? Schedule one by hand: one template, one person, one time.",
    doorSentence: "One request per reminder, under your own id.",
    schedule: "schedule",
    move: "move",
    cancel: "cancel",
    fullRequest: "The full request · schedule one send",
    footnote: "Every send is scheduled one by one, up to 90 days ahead. Nothing repeats on its own.",
  },

  example: {
    bookedTitle: "An appointment is booked",
    bookedNote: "Your system schedules the reminder under the appointment's id.",
    bookedDay: "Fri 20 Nov, 09:00",
    movedTitle: "The appointment moves",
    movedNote: "Same id, new time. Cancel it and nothing is sent.",
    movedDay: "Sat 21 Nov, 11:30",
    was: "was",
    sentTitle: "Ana gets it on time",
    sentNote: "On time, or not at all: one that cannot go out within the hour is never sent.",
    business: "Your business",
    body: "Hi {{1}}, a reminder of your appointment today at {{2}}.",
    values: { 1: "Ana", 2: "13:30" } as Record<number, string>,
  },

  cancelDialog: {
    title: "Cancel this scheduled send?",
    keep: "Keep it",
    confirm: "Cancel send",
    busy: "Cancelling…",
    copy: (to: string, day: string, clock: string, zone: string) =>
      `It will not be sent to ${to} on ${day} at ${clock} ${zone}. It can be scheduled again under the same key.`,
    tooLate: "Too late to cancel",
    alreadyEnded: (phrase: string) => `It already ended: ${phrase}.`,
    ended: {
      sending: "is being sent",
      sent: "was sent",
      expired: "expired",
      failed: "failed",
      unknown: "has an unknown outcome",
      pending: "pending",
      cancelled: "cancelled",
    },
  },

  sheet: {
    title: "Schedule a send",
    description: "One approved template, to one person, at a time you choose.",
    emptyTemplates: "Only an approved template can be scheduled. Approved templates appear here.",
    changeTemplate: "Change template",
    submit: "Schedule",
    submitFor: (when: string) => `Schedule for ${when}`,
    notScheduled: "Not scheduled",
    fileTooEarly: (days: number) =>
      `Meta keeps an uploaded file ${days} days, and this send could go out later. Pick an earlier time, or remove the file and paste a public link.`,
    couldNotComplete: "The console could not complete the request. Check the list before trying again.",
  },

  when: {
    heading: "When",
    day: "Day",
    time: "Time",
    ifDelayed: "If delayed",
    notSentAfter: (label: string) => `Not sent after ${label}`,
    delays: ["15 minutes", "1 hour", "3 hours", "1 day", "7 days"],
    change: "Change",
    delayNote: "If Eccos cannot send it by then, it is not sent.",
    key: "Key",
    keyTitle: "1 to 128 letters, digits and . _ : -",
    keyNote:
      "It identifies this send in the list. Do not use a name or a phone number: the key appears in addresses and audit lines.",
    zoneName: (city: string) => `${city} time`,
    dstSkipped: (time: string, date: string, zone: string, resolved: string) =>
      `${time} does not exist on ${date} in ${zone}; it will send at ${resolved}.`,
    dstTwice: (time: string, date: string, zone: string, zoneName: string) =>
      `${time} happens twice on ${date} in ${zone}; it will send at the first, ${time} ${zoneName}.`,
  },

  problems: {
    pickWhen: "Pick a day and a time.",
    past: "Pick a time in the future. To send it now, use Send test on the template.",
    tooFar: (until: string) => `A send can be scheduled up to 90 days ahead (until ${until}).`,
    countryCode: "Include the country code, starting with +.",
  },

  failure: {
    keyExists: (existing: { status: string; when: string } | null) =>
      `A send with this key already exists${existing ? ` (${existing.status} for ${existing.when})` : ""}. Choose another key.`,
    invalidTime: "That time cannot be scheduled.",
    invalidRequest: "Eccos refused this request.",
    accountSuspended: "Eccos suspended this workspace, so nothing can be scheduled.",
    wabaSuspended: "Eccos suspended this WhatsApp Business account, so nothing can be scheduled from it.",
    bulkPaused: (reason: string | null): string =>
      reason === "meta_368"
        ? "Meta temporarily blocked this account for a policy violation, so scheduled sends are paused until Eccos support lifts the pause. Nothing was scheduled."
        : "Meta rates one of this account's numbers as low quality, so scheduled sends are paused until it recovers. Nothing was scheduled.",
    relayOnly: "This workspace does not store message content, so nothing can be scheduled.",
    subscriptionRequired: "Sending is paused for this workspace, so nothing can be scheduled.",
    noPhone: "This number is no longer connected to the account.",
    tooManyPending: "This account already holds 50,000 pending sends, which is the limit.",
    templateNotApproved: (template: string, status: string | null) =>
      `${template} is no longer approved: Meta now lists it as ${status ?? "not approved"}. Nothing was scheduled.`,
    templateNotFound: (template: string) => `Meta no longer lists ${template}. Nothing was scheduled.`,
    templatesUnreachable: "Eccos could not check the template with Meta. Nothing was scheduled. Try again.",
  },
};

export type ScheduledCopy = typeof en;
