import type { SignupErrorCode, SignupErrorCopy } from "../../lib/connect-result";

/**
 * Word budget, enforced by tests/connect-copy-locales.test.ts on every locale:
 * `title` ≤7 words, `line`/`warn` ≤12, `label` ≤5, `action` ≤4, `path` ≤4 chips
 * of ≤5 words, `detail` ≤40, and each `signupErrors` body one sentence.
 */

/** Where a fix happens: the chip above its path. */
export type FixPlace = "app" | "computer" | "meta";
export type FixCard = {
  title: string;
  line: string;
  where?: FixPlace;
  /** The labels to tap, verbatim from Meta's interface, in order. */
  path?: string[];
  /** The same path on iPhone, where its labels differ. */
  iphone?: string[];
  detail?: string;
};

const signupErrors: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": { title: "Another business portfolio holds this number", body: "Ask your previous WhatsApp provider to release it, then start again." },
  "3441069": { title: "This number is on the regular WhatsApp app", body: "Move it to the WhatsApp Business app, or use another number." },
  "3441070": { title: "This number is in use on WhatsApp", body: "Start again with the Business app option, or use another number." },
  "3441072": { title: "This number is on the WhatsApp Business app", body: "Start again with the Business app option, or use another number." },
  "3441090": { title: "Another account in your portfolio holds this number", body: "Remove it from that account in WhatsApp Manager, then start again." },
  "3441071": { title: "Your Facebook account needs two-factor authentication", body: "Turn it on in Facebook's security settings, then start again." },
  "3441075": { title: "Two-step verification is on for this number", body: "Turn off the number's WhatsApp PIN, then start again." },
  "2655145": { title: "Meta has restricted your Facebook account", body: "Review it in Meta's Business Support Home, or ask a colleague to connect." },
  "2655123": { title: "A Facebook Page is linked to this number", body: "Unlink the Page from the number, or use another number." },
  "2655082": { title: "A Facebook Page is linked to this number", body: "Unlink the Page from the number, or use another number." },
  "3441093": { title: "This number is still being disconnected", body: "Try again later, as it can take more than a day." },
  "2494064": { title: "This number is registered elsewhere on WhatsApp", body: "Remove it from the other app or provider, or use another number." },
};

/** The connect flow (first-run wizard and the add-number dialog), in English. Every locale carries the same keys. */
export const en = {
  lang: "en",
  languageLabel: "Language",
  steps: ["Start", "Meta", "Set up", "Test"],
  progress: (step: number, total: number) => `Step ${step} of ${total}`,
  back: "Back",
  /** What a screen reader hears for a live step's state, which is only drawn. */
  stepper: { done: "Done: ", now: "Now: ", next: "Next: " },
  copyLabels: { copy: "Copy", copied: "Copied", failed: "Copy failed" },
  founder: { stuck: "Stuck?", write: "Write to Santi" },

  start: {
    title: "Connect your WhatsApp",
    line: "Five minutes, and your number stays yours.",
    needs: [{ label: "Your Facebook" }, { label: "Your phone at hand" }],
    where: { label: "Where is your number?" },
    businessApp: { label: "In WhatsApp Business", line: "The app keeps working." },
    newNumber: {
      label: "It's a new number",
      line: "Meta sends a code by SMS.",
      warn: "If it's on WhatsApp, the app stops working.",
    },
    regular: { action: "I have regular WhatsApp" },
    open: { action: "Open Meta" },
    ready: { line: "Ready. Click again to open Meta." },
    computer: { label: "Better on a computer", action: "Copy link" },
    check: {
      label: "Before you open Meta",
      line: "Meta reports one problem per try. Check all five first.",
      answers: { yes: "Yes", no: "No", unsure: "Not sure" },
      how: { action: "How do I check?" },
      release: { action: "Get it released" },
      items: {
        admin: {
          line: "My Facebook is admin of the business portfolio",
          detail: "In Business Settings, under People, your access must be “Full access”. No portfolio yet? Meta lets you create one.",
        },
        app: { line: "WhatsApp Business is up to date", detail: "Update it from the App Store or Google Play." },
        "meta-ai": { line: "Meta Business Agent is off in the app" },
        page: { line: "The number is not linked to a Facebook Page" },
        provider: {
          line: "The number is not with another provider",
          detail: "Was it ever connected to a chatbot, CRM, agency or another WhatsApp API provider? Then it is probably still there.",
        },
      },
    },
  },

  /** Shown before Meta opens when the workspace cannot add a number; reconnecting one it has stays open. */
  subscription: {
    title: "New numbers need a subscription",
    line: "A number already in this workspace can still be reconnected.",
  },

  live: {
    kicker: { label: "Live" },
    title: "Keep going in Meta's window",
    line: "This page updates by itself.",
    screens: {
      login: { label: "Log in with Facebook" },
      business: { label: "Pick your business" },
      qr: { label: "Scan the QR" },
      chats: { label: "Pick your chats" },
      number: { label: "Type your number" },
      code: { label: "Enter the code" },
    },
    tips: {
      qr: { label: "Won't scan?", path: ["Use an access code instead"] },
      greyed: { label: "Number greyed out?", path: ["Add a new phone number"] },
    },
    slow: { line: "Don't see the window? Look behind this one." },
    cancel: { action: "Cancel" },
    reopen: { action: "Open Meta again" },
  },

  connected: {
    title: "Your number is connected",
    yourNumber: { label: "Your number" },
    continue: { action: "Continue" },
    suspect: { line: "Meta refused the history import. Send a test before relying on it." },
    selfTest: {
      title: "Send me a test WhatsApp",
      line: "It goes to your personal mobile and proves your number works.",
      phone: { label: "Your personal mobile", sample: "+34 600 111 222" },
      send: { action: "Send the test" },
      sending: { label: "Sending" },
      sent: { line: "Sent. Waiting for it to reach your phone." },
      stalled: { line: "Meta hasn't confirmed it yet. Check the number and send again." },
      delivered: { line: "Delivered. Your number works." },
      invalid: { line: "Write it with its country code, starting with +." },
      business: { line: "That is the number you just connected. Use your personal one." },
      noSample: { line: "Meta's sample message is missing. Continue to test another way." },
      failed: { line: "We couldn't send the test. Try again in a moment." },
      /** `reason` is the console's words for Meta's code, when it has them. */
      undelivered: (reason: string | null) => `Meta did not deliver it${reason ? `: ${reason}` : ""}. Check the number and try again.`,
    },
  },

  stuck: {
    title: "Where did you get stuck?",
    line: "Nothing changed on your number.",
    tiles: {
      login: { label: "Logging in to Facebook" },
      qr: { label: "The QR code" },
      refused: { label: "Meta refused my number" },
    },
    reopen: { action: "Open Meta again" },
    otherNumber: { action: "Use another number" },
    other: { action: "Something else" },
    stillOpen: { line: "Still in Meta's window, or finished there?", action: "See what to do" },
  },

  /** The SDK said Meta's window closed, but nothing shows it did: it may still be open. */
  lost: {
    title: "Eccos lost contact with Meta's window",
    line: "It may still be open. If so, you can finish there.",
    label: "Did you finish in Meta?",
    finished: { action: "Yes, I finished" },
    reopen: { action: "No, open Meta again" },
    /** They said they finished there: nothing reached Eccos, and the remedy is to repeat it elsewhere. */
    told: {
      title: "Your number is not connected yet",
      line: "What you did in Meta did not reach Eccos.",
      detail: "Try repeating the connection in another browser.",
      copy: { action: "Copy address" },
      back: { action: "Back, I didn't finish" },
      /** Read as: again, then the link. */
      again: "If it happens again,",
      write: { action: "write to us" },
    },
  },

  said: {
    title: "What did Meta say?",
    line: "Tap the one you saw.",
    tiles: {
      "meta-ai": { label: "Meta Business Agent" },
      page: { label: "Facebook Page" },
      provider: { label: "Another business portfolio" },
      unverified: { label: "Number greyed out / Not eligible" },
    },
  },

  fix: {
    done: { action: "Done, open Meta" },
    reopen: { action: "Open Meta again" },
    otherNumber: { action: "Use another number" },
    seeAlso: { label: "See also:" },
    stepByStep: { label: "See step by step" },
    platforms: { android: "Android", iphone: "iPhone" },
    places: {
      app: { label: "In the WhatsApp Business app" },
      computer: { label: "On the computer" },
      meta: { label: "In Meta's window" },
    },
    openSettings: { action: "Open Business Settings" },
    openFacebook: { action: "Open facebook.com" },
    copyRelease: { action: "Copy a message" },
    release:
      "Hello. We are moving our WhatsApp number to another provider. Please release it from your WhatsApp Business account so we can connect it there. Meta reports it is still in your business portfolio (error 3441067). Thank you.",
    failTitle: "The connection did not finish",
    workspaceTitle: "This number is in your other workspace",
  },

  cards: {
    "meta-ai": {
      title: "Disconnect Meta's AI",
      line: "Your chats and the app stay.",
      where: "app",
      path: ["Tools", "Meta Business Agent", "Response settings", "Disconnect AI"],
      iphone: ["Tools", "Meta Business Agent", "Response settings", "Delete your AI agent"],
      detail: "It is under Tools, not Settings. Confirm with “Disconnect and delete my AI”. Meta's guide: faq.whatsapp.com/1326310392254030.",
    },
    page: {
      title: "Unlink the Facebook Page",
      line: "The Page's WhatsApp button will stop working.",
      where: "app",
      path: ["Settings", "Business tools", "Facebook & Instagram", "Remove WhatsApp"],
      detail: "If Meta's error shows an unlink link, use it. Want WhatsApp on the Page anyway? Link another number, or add a wa.me link.",
    },
    provider: {
      title: "Another provider has your number",
      line: "Ask them to release it; it takes a day or two.",
    },
    unverified: {
      title: "Unlink the unverified copy",
      line: "Then type your number by hand in Meta.",
      where: "computer",
      path: ["WhatsApp accounts", "Your test account", "Linked WhatsApp accounts", "Unlink"],
      detail: "An unfinished copy sits in another WhatsApp account of your business, often a developer test app. Then, when Meta lists numbers, choose “Add a new phone number”.",
    },
    qr: {
      title: "Use a code instead of the QR",
      line: "Keep WhatsApp Business open on your phone.",
      where: "meta",
      path: ["Use an access code instead"],
      detail: "Is the number on the phone you are reading this on? Use a computer. Did Meta say the number lacks activity? Use the app for about a week first.",
    },
    login: {
      title: "Log in to Facebook first",
      line: "Then come back and open Meta again.",
    },
    pin: {
      title: "Meta asks for the six-digit PIN",
      line: "It is two-step verification, not the SMS code.",
      where: "app",
      path: ["Settings", "Account", "Two-step verification", "Turn off"],
      detail: "Did another service set it? Ask them to turn it off, or to give you the PIN.",
    },
    "regular-app": {
      title: "Move to WhatsApp Business first",
      line: "Your chats come with you.",
      detail: "Install WhatsApp Business, sign in with the same number and bring your chats. Meta often wants about a week of normal use before it connects.",
    },
    "portfolio-limit": {
      title: "Choose the business portfolio you already have",
      line: "Meta won't let you create another one.",
      where: "meta",
      detail: "Meta limits how many portfolios one person can create. When Meta asks for the business portfolio, pick an existing one. None works? Delete an unused one in Business Settings; the deletion takes 24 hours to become final.",
    },
    popup: {
      title: "Your browser blocked Meta",
      line: "Allow pop-ups for this site, once.",
      path: ["Blocked pop-up icon", "Always allow", "Done"],
      detail: "No icon at the right of the address bar? Open the lock icon at its left, then Site settings, and set Pop-ups and redirects to Allow.",
    },
  } satisfies Record<string, FixCard>,

  signupErrors,
  unknownSignupError: { title: "Meta didn't connect the number", line: "Open Meta again, or write to us." },

  write: {
    title: "Write to me, we'll fix it",
    line: "I'm Santi, and I read every message myself.",
    field: { label: "What happened?" },
    technical: { label: "Santi also sees:" },
    send: { action: "Send to Santi" },
  },
};

export type ConnectCopy = typeof en;
