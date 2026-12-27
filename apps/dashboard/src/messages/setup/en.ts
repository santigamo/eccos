import { plural } from "../../i18n/format";
import type { Locale } from "../../i18n/locales";

/** The /setup wizard, its paywall, and the setup-window strip. `**bold**` and `code` in a sentence are marked up by `lib/rich-text`. */

/** One tool's guide: what it is called, what an address belongs to there, and the clicks that end with it copied. */
export type ToolGuideCopy = {
  /** How a sentence names it: "Make", "your system". */
  name: string;
  /** The same at the start of a sentence. */
  nameCap: string;
  /** The picker's one line. */
  detail: string;
  /** What the address belongs to there: a scenario, a workflow, a Zap. */
  owner: string;
  steps: { text: string; note?: string }[];
  /** What keeps it listening during the test. */
  listen: string;
  /** The first fix when it refused. */
  fix: string;
};

export const en = {
  page: { title: "Set up WhatsApp", kicker: "First run" },
  done: "Done",
  continueToConsole: "Continue to the console",
  copyLabels: { copy: "Copy", copied: "Copied", failed: "Copy failed" },

  /** What really gets sent to the operator's own phone, so it is in their language. */
  sample: { message: "Hello, this is a test", reply: "Hi! We got your message." },

  window: {
    /** The language its dates are formatted in. */
    locale: "en" as Locale,
    units: { day: "d", hour: "h", minute: "min" },
    /** `count` is "2 d 23 h" or "5 days". */
    left: (count: string) => `${count} left`,
    days: (n: number) => plural("en", n, { one: `${n} day`, other: `${n} days` }),
    earlyAccess: (days: string) => `Early access ends in ${days}. Subscribe to keep sending.`,
    /** A date and a clock time: "Sat 28 Nov at 10:42". */
    at: (date: string, time: string) => `${date} at ${time}`,
    stripEarly: "Early access",
    stripWindow: "Setup window",
    subscribeNow: "Subscribe now to avoid a pause.",
    pausesOn: (when: string) => `Sending and forwarding pause on ${when}.`,
    pausesUnless: (when: string) => `Sending and forwarding pause on ${when} unless you subscribe.`,
    startSubscription: "Start subscription",
  },

  paused: {
    title: "Subscribe to resume, then test",
    body: "Sending and forwarding are paused, so a live test cannot pass yet. Once the subscription is active, come back here and test your setup.",
  },

  goal: {
    connected: "Connected",
    title: "Your number is connected. What do you want to do first?",
    intro: "Pick one to start. You can add the others later.",
    notSure: "Not sure? Start with the first one. It takes one minute.",
    choices: {
      inbox: { title: "Just answer from Eccos", detail: "Read and reply to your WhatsApp chats here, from any computer. Nothing else to set up." },
      tool: { title: "Connect it to my tool", detail: "Every new message goes to Make, n8n, Zapier or your own system, the moment it arrives." },
      software: { title: "Send from my software", detail: "Your program sends WhatsApp messages through Eccos. Best with a developer at hand." },
    },
  },

  pick: {
    title: "Which tool should get your messages?",
    intro: "We will show you the exact clicks for it.",
    later: "You can change tool later, in Webhooks.",
    otherTitle: "My own system, or another tool",
  },

  guides: {
    make: {
      name: "Make",
      nameCap: "Make",
      detail: "You build scenarios by joining blocks, with no code.",
      owner: "scenario",
      steps: [
        { text: "In Make, create a new scenario." },
        { text: "Add the module called **Webhooks**, then choose **Custom webhook**." },
        {
          text: "Click **Add**, give it any name, then click **Copy address to clipboard**.",
          note: "Make shows a link that starts with `https://hook`. That link is the address.",
        },
      ],
      listen: "Keep Make open and click **Run once** so it listens.",
      fix: "In Make, check the scenario is on, or click **Run once**.",
    },
    n8n: {
      name: "n8n",
      nameCap: "n8n",
      detail: "You build workflows, in the cloud or on your own server.",
      owner: "workflow",
      steps: [
        { text: "In n8n, create a new workflow." },
        { text: "Add the **Webhook** trigger and set its HTTP method to **POST**." },
        { text: "Copy its **Production URL**.", note: "Then turn the workflow on, so the address answers." },
      ],
      listen: "Keep the workflow turned on so it listens.",
      fix: "In n8n, check the workflow is on and you copied the **Production URL**.",
    },
    zapier: {
      name: "Zapier",
      nameCap: "Zapier",
      detail: "You build Zaps that join your apps together.",
      owner: "Zap",
      steps: [
        { text: "In Zapier, create a new Zap." },
        { text: "For the trigger, choose **Webhooks by Zapier**, then **Catch Hook**." },
        { text: "Click **Continue** and copy the webhook URL.", note: "It starts with `https://hooks.zapier.com`." },
      ],
      listen: "Keep Zapier open on **Test trigger**.",
      fix: "In Zapier, check the Zap is published, or open its trigger test again.",
    },
    other: {
      name: "your system",
      nameCap: "Your system",
      detail: "Anything that can receive data at a web address. Your developer will know.",
      owner: "system",
      steps: [
        { text: "Ask your developer for the web address where your system receives data." },
        { text: "It must accept a POST with JSON and answer with a 2xx status." },
      ],
      listen: "Your system must be running and reachable from the internet.",
      fix: "Check your system is running and answers a POST at that address.",
    },
  } as Record<"make" | "n8n" | "zapier" | "other", ToolGuideCopy>,

  address: {
    /** `name` is null for the generic "your system" guide. */
    title: (name: string | null) => (name ? `Get your webhook address from ${name}` : "Get your webhook address"),
    whatIs: "What is a webhook address?",
    whatIsBody: (owner: string) =>
      `A web link that belongs to your ${owner}. Eccos sends every new WhatsApp message to that link, the moment it arrives.`,
    paste: "Paste the address here.",
    hint: "The full public link, starting with https://",
    failed: "We couldn't save that address. Check it's the full link and try again.",
    save: "Save and test",
  },

  key: {
    title: "Create your API key",
    whatIs: "What is an API key?",
    whatIsBody:
      "A password for your software. With it, your program can send WhatsApp messages through Eccos. Keep it secret, like a bank PIN.",
    nameLabel: "Give it a name, so you recognise it later",
    namePlaceholder: "Booking system",
    nameHint: "For example, the name of the program that will use it.",
    failed: "We couldn't create the key. Try again in a moment.",
    create: "Create key",
  },

  send: {
    title: "Send a test to your own phone",
    intro: "Three steps. When the message reaches your phone, your setup is complete.",
    copyKey: "Copy your key now.",
    onlyOnce: "We show it only once.",
    phone: "Type your own phone number, with country code.",
    example: "Paste this example into a terminal, or pass it to your developer.",
    copyExample: "Copy example",
    sampleNote: "It sends Meta's sample message, Hello World.",
    /** `reason` is Meta's own reason, when it gave one. */
    notDelivered: (reason: string | null) => `Meta did not deliver it${reason ? `: ${reason}` : ""}. Check the number and send again.`,
    waiting: "Waiting for the message to reach your phone",
    failed: "We couldn't send the test. Try again in a moment.",
    sendHere: "No terminal? Send it from here",
  },

  inbox: {
    title: "Send a WhatsApp to your own number",
    intro: "Scan the code with another phone, yours or a colleague's. Your message shows up here in a few seconds.",
    chatTitle: "Your message",
    chatPlaceholder: "Your message will appear here",
    waitingBold: "Waiting for your message.",
    waitingRest: "This page updates on its own.",
    skip: "Skip the test and open the inbox",
    arrivedTitle: "It arrived. Now answer it.",
    arrivedIntro: "When your reply reaches the phone, your setup is complete.",
    stepArrived: "Message arrived",
    stepAnswer: "You answer it",
    stepAnswerNote: "The reply is ready on the right. Send it as it is, or write your own.",
    stepReached: "Your reply reaches the phone",
    notDelivered: (reason: string | null) => `Meta did not deliver the reply${reason ? `: ${reason}` : ""}. Try once more from the inbox.`,
    waitingConfirm: "Waiting for the phone to confirm it got your reply.",
    fromInbox: "Answer from the inbox instead",
    replyLabel: "Your reply",
    sendReply: "Send reply",
    replyHint: "You can change the text. It is a real message.",
    replyFailed: "We couldn't send the reply. Try again in a moment.",
  },

  test: {
    notReceived: "Not received yet",
    unreachableTitle: "We couldn't reach that address",
    unreachableBody: (owner: string) => `Check it's correct and your ${owner} is on. Your message is safe in Eccos.`,
    refusedTitle: (name: string) => `Your message arrived, but ${name} did not accept it`,
    refusedBody: (nameCap: string, status: number | null, owner: string) =>
      `${nameCap} answered with an error (${status}). Most often the address was copied incompletely, or the ${owner} is switched off. Your message is safe in Eccos.`,
    noAnswer: "No answer from the address",
    answered: (nameCap: string, status: number | null) => `${nameCap} answered ${status}`,
    whatToDo: "What to do",
    copyAgain: (name: string | null) => (name ? `Copy the address again in ${name} and paste it here.` : "Check the address with your developer and paste it here."),
    copyAgainNote: "Check that nothing is missing at the end.",
    changeAddress: "Change the address",
    tryAgain: "Try again",
    nowTitle: "Now send a WhatsApp to your number",
    nowIntro: (name: string) => `Scan the code with another phone and tap send. We show you here the moment ${name} receives it.`,
    live: "Live",
    saved: "Address saved",
    messageArrived: "Message arrived",
    waitingMessage: "Waiting for a message on your number",
    confirms: (nameCap: string) => `${nameCap} confirms it received it`,
    completes: "That completes your setup.",
    arrivedLine: (name: string) => `Message arrived. Waiting for ${name} to answer.`,
    updates: "This page updates on its own.",
    fallbackChat: "Your message",
    fallbackText: "Message",
  },

  selfTest: {
    qr: (phone: string) => `QR code that opens a WhatsApp chat with ${phone}`,
    point: "Point any phone's camera here. WhatsApp opens with the message ready. Tap send.",
    orType: "Or type it yourself",
    otherPhone: "Use a different phone than the one that has this number.",
  },

  chat: { label: "The chat, as WhatsApp shows it" },

  /** The proof's one line: `time` arrives marked up as code. */
  proof: {
    delivered: (who: string, time: string) => `Delivered to ${who} at \`${time}\`.`,
    received: (who: string, time: string) => `Received from ${who} at \`${time}\`.`,
    accepted: (nameCap: string, time: string) => `${nameCap} accepted it at \`${time}\`.`,
  },

  paywall: {
    title: "It works. Your number is live on Eccos.",
    itWorks: "It works",
    theProof: "The proof",
    keepRunning: "Keep it running",
    price: (euros: number) => `${euros} € per month`,
    priceFor: (numbers: number) => (numbers > 1 ? `for your ${numbers} numbers, + VAT` : "for this number, + VAT"),
    bullets: ["Eccos never charges per message.", "Each extra number adds 3 € per month.", "Cancel whenever you want. Your number stays yours."],
    start: (euros: number) => `Start subscription · ${euros} €/month`,
    askAdmin: "Ask an owner or admin of this workspace to start the subscription.",
    /** `count` is the time left in the window, "2 d 23 h". */
    notReady: (count: string) =>
      `Not ready yet? Your setup window has ${count} left. After that, sending stops and messages are not passed on until you subscribe. Nothing is deleted.`,
  },
};

export type SetupCopy = typeof en;
