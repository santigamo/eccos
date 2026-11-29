import type { ReactNode } from "react";
import { plural } from "../../i18n/format";

/** Wraps a phrase the sentence stresses; the page decides how it looks. */
export type Strong = (text: string) => ReactNode;

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

/** The /billing page and the billing summary on /settings. */
export const en = {
  page: { title: "Billing", kicker: "Workspace", notEnabled: "Billing is not enabled on this console." },

  panel: {
    title: "Billing",
    description: "Eccos Cloud is billed per connected number, never per message.",
    status: "Status",
    openBilling: "Open billing",
    connectedNumbers: "Connected numbers",
  },

  /** What /billing says on the way back from a Creem checkout. */
  returned: {
    confirming: "Creem is still confirming the checkout. Reload this page in a few seconds.",
    active: "Your subscription is active. You can add numbers now.",
  },

  status: {
    setup: "No subscription yet",
    active: "Active",
    past_due: "Payment failed, retrying",
    cancelled: "Cancelled, active until the period ends",
    paused: "Paused",
    closed: "No active subscription",
    separate: "Billed separately",
    notNeeded: "No subscription needed",
  },

  payment: {
    paid: "Paid",
    pending: "Pending",
    refunded: "Refunded",
    partialRefund: "Partly refunded",
    chargedBack: "Charged back",
    cancelled: "Cancelled",
    notPaid: "Not paid",
  },

  creemNote: "Opens the secure page of Creem, our payment partner.",
  cardNote: "You add your card on the secure page of Creem, our payment partner.",
  redirectFailed: "Billing could not be opened. Try again.",
  viewOnly: " · view only",
  memberOnly: "Only owners and admins can change billing. Ask an owner or admin of this workspace.",

  stages: {
    unconnected: {
      label: "Not set up yet",
      title: "Connect your first number",
      body: "Your first number works without a subscription. You subscribe once a message has gone through it.",
    },
    notActivated: {
      label: "Not set up yet",
      title: "Your number is connected, but no message has gone through yet",
      body: (deadline: string | null, strong: Strong): ReactNode[] => [
        "Finish the setup and send or receive one message through Eccos.",
        ...(deadline ? [" If that has not happened by ", strong(deadline), ", the number is paused until you subscribe."] : []),
        " Finishing the setup does not need a card.",
      ],
      notes: ["Subscribing now is optional.", "You can also do it after your first message."],
    },
    window: {
      label: "Setup window",
      title: "Your number works. Subscribe to keep it running.",
      body: (activated: string, ends: string, strong: Strong): ReactNode[] => [
        `Your first message went through on ${activated}. The setup window ends on `,
        strong(ends),
        " and cannot be made longer. After that, sending stops and messages are not passed on to your tool until you subscribe. Nothing is deleted.",
      ],
    },
    earlyAccess: {
      label: "Early access",
      title: (days: number) =>
        `Early access ends in ${plural("en", days, { one: `${days} day`, other: `${days} days` })}. Subscribe to keep sending.`,
      body: (date: string, strong: Strong): ReactNode[] => [
        "On ",
        strong(date),
        " sending stops and messages are not passed on to your tool until you subscribe. Nothing is deleted.",
      ],
    },
    active: {
      label: "Active",
      titleManager: "Your subscription is active. Everything is running.",
      titleMember: "The subscription is active. Everything is running.",
      body: (numbers: number, price: string, next: string | null) =>
        `${plural("en", numbers, { one: `${numbers} number`, other: `${numbers} numbers` })}, ${price} per month + VAT.${next ? ` Next charge on ${next}.` : ""}`,
    },
    pastDue: {
      label: "Payment failed",
      title: "Your last payment did not go through",
      body: (strong: Strong): ReactNode[] => [
        "We could not charge your card. We will try again in a few days. ",
        strong("Nothing is paused: your numbers keep working."),
        " Update the card so the next try goes through.",
      ],
      action: "Update card",
    },
    cancelled: {
      label: "Cancelled",
      title: (ends: string | null) => (ends ? `Cancelled. Everything works until ${ends}.` : "Cancelled. Everything works until the period ends."),
      body: (ends: string | null) =>
        `Until then nothing changes. ${ends ? `On ${ends}` : "When it ends"} your numbers are paused: sending stops and messages are not passed on to your tool. New messages are still saved, and nothing is deleted.`,
      action: "Keep my subscription",
      note: "Changed your mind? You can undo it until shortly before that date.",
    },
    paused: { label: "Paused", title: "Your number is paused. Nothing was deleted." },
    closed: { label: "No subscription", title: "There is no active subscription. Nothing was deleted." },
    pausedBody: {
      windowEnded: (date: string) => `The setup window ended on ${date}.`,
      stopped: "Stopped for now:",
      stoppedBody: " sending messages, and passing messages on to your tool.",
      working: "Still working:",
      workingBody: " new messages are saved, you can read everything here, and your number stays registered with Meta.",
      note: "Everything goes live again the moment you subscribe.",
    },
    separate: {
      label: "Billed separately",
      title: "This workspace is not charged here",
      body: "The organisation that set up this workspace pays for it. You can connect numbers and use everything. There is nothing to pay or to set up on this page.",
      question: "A question about the bill? Ask whoever invited you.",
    },
  },

  actions: {
    finishSetup: "Finish setup",
    startSubscription: "Start subscription",
    startPrice: (price: string) => `Start subscription · ${price}/month`,
    addNumber: "Add a number",
  },

  timeLeft: (time: string) => `${time} left`,
  daysLeft: (days: number) => `${plural("en", days, { one: `${days} day`, other: `${days} days` })} left`,
  units: { day: "d", hour: "h", minute: "min" },
  at: "at",

  plan: {
    title: "Plan",
    descriptionSeparate: "The numbers connected to this workspace.",
    description: "You pay for each connected number. Eccos never charges per message.",
    number: "Number",
    countedAs: "Counted as",
    perMonth: "Per month",
    firstNumber: "First number",
    extraNumber: "Extra number",
    billedSeparately: "Billed separately",
    included: "Included",
    totalPerMonth: "Total per month",
    vat: "+ VAT",
    separateNote: "Adding a number does not create a charge on this page.",
    secondNeedsSubscription: "A second number needs the subscription first.",
    firstCosts: (price: string) => `Your first number costs ${price} per month.`,
    keeps: (numbers: number, next: string) =>
      `Adding ${ORDINALS[numbers] ? `a ${ORDINALS[numbers]} number` : "another number"} keeps the price at ${next} per month.`,
    adds: (numbers: number, added: string, next: string) =>
      `Adding ${ORDINALS[numbers] ? `a ${ORDINALS[numbers]} number` : "another number"} would add ${added}, so ${next} per month.`,
    tierFive: (flat: string) => `From six numbers the price stops growing: ${flat} per month for up to fifteen.`,
    tierFifteen: (flat: string, next: string) => `Up to fifteen numbers stay at ${flat} per month; from sixteen it is ${next} for up to fifty.`,
    tierFifty: (flat: string, each: string) => `Up to fifty numbers stay at ${flat} per month; past fifty each one adds ${each}.`,
  },

  nextCharge: {
    title: "Next charge",
    cancelledDescription: "You cancelled, so there are no more charges.",
    description: "Charged once a month, on the same day.",
    retryingDescription: "A failed payment is tried again on its own. Nothing is paused meanwhile.",
    date: "Date",
    amount: "Amount",
    none: "None",
    noneEnds: (date: string) => `None. The subscription ends on ${date}`,
    nothingMore: "Nothing more will be charged",
    retryDate: "We try again in a few days",
    onSecurePage: "Shown on the secure page of Creem",
    plusVat: "plus VAT",
  },

  card: {
    title: "Card and invoices",
    nothingYet: "Nothing to show yet.",
    appearOnSubscribe: "They appear here once you subscribe.",
    appearBody: " You add your card on the secure page of Creem, our payment partner. Eccos never sees or stores it.",
    memberDescription: "Kept for owners and admins.",
    memberStrong: "You cannot see the card, the invoices or the option to cancel.",
    memberBody: " If you need an invoice or want to change something, ask an owner or admin.",
  },

  paymentMethod: {
    title: "Payment method",
    description: "Eccos never sees or stores your card number.",
    card: "Card",
    keptByCreem: "Your card is kept by Creem",
    update: "Update card",
  },

  invoices: {
    title: "Invoices",
    description: "One invoice for every payment, for your accountant.",
    none: "No payments yet.",
    date: "Date",
    status: "Status",
    amount: "Amount",
    pdf: "The PDF files are on the secure page of Creem, our payment partner. You can add your company name and tax number there.",
    download: "Download invoices",
  },

  change: {
    description: "Owners and admins can change billing. Other members can only look.",
    priceTitle: "Price changes",
    title: "Change or cancel",
    follows: "The price follows your numbers on its own.",
    followsBody: " Connect a number and it goes up. Remove one and it goes down from the next charge. There is no plan to pick.",
    untilDate: (date: string) => `until ${date}`,
    untilEnd: "until the period ends",
    ifYouCancel: "If you cancel",
    ifYouCancelBody: (until: string) =>
      `, everything keeps running ${until}. After that your numbers are paused. Nothing is deleted, and you can come back whenever you want.`,
    cancel: "Cancel subscription",
  },

  afterPayment: {
    title: "After you subscribe",
    description: "Your stored messages wait for your decision.",
    strong: "Everything goes live again at once.",
    before: " The messages stored meanwhile then wait on ",
    link: "Numbers",
    after: ", and you choose whether to pass them on. If your tool answers customers on its own, they may get late replies, so nothing is sent until you click.",
  },
};

export type BillingCopy = typeof en;
