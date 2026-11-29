import type { SignupErrorCode, SignupErrorCopy } from "../connect-result";

/** A numbered instruction, with an optional note under it and an optional link to open. */
export type GuideStep = { text: string; note?: string; link?: { href: string; label: string } };
/** A live fact, as said once seen and while still to come. */
type Pair = [done: string, todo: string];
export type Guide = { title: string; body: string; steps: GuideStep[] };

const BUSINESS_SETTINGS = "https://business.facebook.com/settings";
const META_AI_FAQ = "https://faq.whatsapp.com/1326310392254030";

const PAGE_LINKED: SignupErrorCopy = {
  title: "A Facebook Page is linked to this number",
  body: "In Meta Business Suite, remove the Page under Settings, Accounts, Pages, or use another number.",
};

const signupErrors: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": {
    title: "Another business portfolio holds this number",
    body: "Usually your previous WhatsApp provider. Ask them to release the number, then start again.",
  },
  "3441069": {
    title: "This number is on the regular WhatsApp app",
    body: "Move it to the WhatsApp Business app and choose the Business app option, or use another number.",
  },
  "3441070": {
    title: "This number is in use on WhatsApp",
    body: "If it is on the Business app, start again with the Business app option. Otherwise use another number, or delete its WhatsApp account first.",
  },
  "3441072": {
    title: "This number is on the WhatsApp Business app",
    body: "Start again and choose the Business app option, or use a number that is not on the app.",
  },
  "3441090": {
    title: "Another account in your portfolio holds this number",
    body: "Remove it from that WhatsApp Business account in WhatsApp Manager, then start again.",
  },
  "3441071": {
    title: "Your Facebook account needs two-factor authentication",
    body: "The portfolio that owns this number requires it. Turn it on in Facebook's security settings, then start again.",
  },
  "3441075": {
    title: "Two-step verification is on for this number",
    body: "This is the number's WhatsApp PIN, not your Facebook login. Turn it off, then start again.",
  },
  "2655145": {
    title: "Meta has restricted your Facebook account",
    body: "Review the restriction in Meta's Business Support Home, or ask someone else in your business to connect the number.",
  },
  "2655123": PAGE_LINKED,
  "2655082": PAGE_LINKED,
  "3441093": {
    title: "This number is still being disconnected",
    body: "That can take from a few minutes to more than a day. Try again later, or use another number.",
  },
  "2494064": {
    title: "This number is registered elsewhere on WhatsApp",
    body: "It may be on the WhatsApp app or with another API provider. Remove it there first, or use another number.",
  },
};

/** The connect flow (first-run wizard and the add-number dialog), in English. Every locale carries the same keys. */
export const en = {
  lang: "en",
  languageLabel: "Language",
  steps: ["Get ready", "Your number", "What Meta shows", "Connect", "Set up", "Test"],
  progress: (step: number, total: number) => `Step ${step} of ${total}`,
  back: "Back",
  stepStates: { done: "Done: ", now: "Now: ", next: "Next: " },
  copyLabels: { copy: "Copy", copied: "Copied", failed: "Copy failed" },

  founder: {
    stuck: "Stuck at any point?",
    write: "Write to Santi",
    who: ", who built Eccos. He answers himself.",
    stillStuck: "Still stuck? Write to me.",
    sortIt: "I'm Santi and I built Eccos. Tell me what happened and I will sort it out with you.",
  },

  ready: {
    title: "Let's connect your WhatsApp number",
    lead: "It takes about five minutes. You do not need a card.",
    computerTitle: "This goes better on a computer",
    computerBody: "If the number is on this phone, Meta shows a square code to scan with it. A phone cannot scan its own screen.",
    copyLink: "Copy the link to open there",
    needsLabel: "Have these three things ready",
    needs: [
      {
        title: "A Facebook account",
        body: "Your personal one is fine. Meta owns WhatsApp and uses it to know who you are. Nothing gets posted.",
      },
      {
        title: "The phone with the number, next to you",
        body: "Meta will ask you to scan a code with it, or will send it a code by SMS or call.",
      },
      {
        title: "A number that no other WhatsApp service is using",
        body: "Did a chatbot, a CRM or an agency connect this number before? Ask them to release it first. If you only use it on your phone, you are fine.",
      },
    ],
    ownership: "Your number and your Meta account stay yours.",
    continue: "I have them, continue",
    continueHere: "\u00a0here",
  },

  path: {
    title: "Where do you use this number today?",
    lead: "Pick the one that fits. You cannot change it once Meta's window opens.",
    businessApp: {
      title: "In the WhatsApp Business app on my phone",
      detail: "You keep using the app exactly as today. Eccos works next to it.",
    },
    newNumber: {
      title: "It is a new number, or it is not on WhatsApp",
      detail: "Meta checks it with a code by SMS or call.",
      warn: "A number on WhatsApp today stops working in the app.",
    },
    notSure: "Not sure which app you have?",
    check: "Help me check",
  },

  icon: {
    title: "Which WhatsApp icon is on your phone?",
    lead: "Look at the app you open to answer your customers.",
    regular: { title: "A phone inside a bubble", name: "The app is called WhatsApp." },
    business: { title: "A letter B inside a bubble", name: "The app is called WhatsApp Business." },
    moveTitle: "Then move the number to WhatsApp Business first",
    moveBody: "Meta only links the Business app. Moving takes about ten minutes and your chats come with you.",
    moveSteps: [
      { text: "Install WhatsApp Business from your phone's app store." },
      { text: "Open it and sign in with the same number.", note: "It offers to bring your chats." },
      { text: "Use it as usual.", note: "Meta often asks for about a week of normal use before it lets you connect." },
    ],
    movedContinue: "I moved it, continue",
    continue: "Continue",
  },

  brief: {
    title: "This is what Meta will ask you",
    lead: "Meta opens in its own small window. It shows four screens, in this order. Read them once, so nothing surprises you.",
    newNumberWarnLead: "Is this number on WhatsApp today?",
    newNumberWarn: "It will stop working in the app when you finish. If you want to keep the app, go back and pick the other option.",
    ready: "Ready. Meta opens in its own window.",
    keepOpen: "Keep this page open.",
    open: "Open Meta",
  },

  screens: {
    login: { title: "Log in with Facebook", body: 'Use your own account. If it asks "Continue as you?", say yes.' },
    business: {
      title: "Choose your business",
      body: 'Meta calls it a "business portfolio". Pick yours from the list. If the list is empty, create one with the name of your business.',
    },
    qr: {
      title: "Scan a square code with your phone",
      body: "Meta sends a message to your WhatsApp Business app. Open it, tap the button, and point the phone at the code on your computer screen.",
      accessCode: "If the code does not scan, choose “Use an access code instead” on the same screen.",
    },
    history: {
      title: "Decide about your old chats",
      body: "Say yes to see your recent chats in Eccos too. Say no to start from today. Both work, and your phone keeps everything either way.",
    },
    details: {
      title: "Type your number and your business name",
      body: "Write the number with its country code. The name is what your customers will see, so use the real name of your business.",
    },
    code: {
      title: "Enter the code Meta sends you",
      body: "Choose SMS or a call. A six-digit code reaches the phone in a few seconds. Type it into Meta's window.",
    },
  },

  preflight: {
    question: "Have you used this number with another WhatsApp tool or Meta feature?",
    no: "No",
    yes: "Yes, or not sure",
    lead: "Meta refuses a number that is still tied to any of these, and shows only one at a time. Clear the ones that apply now, in one go:",
    items: [
      {
        title: "Meta's AI agent in the WhatsApp Business app",
        how: "In the app: Tools, then Meta Business Agent, then Response settings, then Disconnect AI.",
      },
      {
        title: "A Facebook Page linked to the number",
        how: "In the app: Settings, then Business tools, then Facebook & Instagram, then Remove WhatsApp (or Unlink). The Page's WhatsApp button stops working. Your chats stay.",
      },
      {
        title: "An unverified copy in another WhatsApp account, such as a developer test app",
        how: "In Business Settings: Accounts, then WhatsApp accounts, then that account, then Linked WhatsApp accounts, then Unlink. Then, in Meta's window, choose “Add a new phone number” and type it.",
      },
      {
        title: "Another WhatsApp provider, such as a chatbot, a CRM or an agency",
        how: "Ask them to release the number from their WhatsApp account, and wait for their confirmation.",
      },
    ],
  },

  live: {
    kicker: "Live",
    opening: "Opening Meta's window",
    open: "Meta's window is open",
    lead: "Finish there. This list updates by itself, you do not need to click anything here.",
    slowTitle: "Don't see Meta's window?",
    slowBody:
      "It may be hiding behind this one. Look for a second browser window. If nothing opened at all, your browser blocked it, and that has a quick fix.",
    showFix: "Show me the fix",
    fixLast: "Click Open Meta again, below.",
    cancel: "Cancel and go back",
    reopen: "Open Meta again",
    stuck: "Stuck inside Meta?",
    stuckItems: {
      qr: { title: "The QR code does not scan", body: "Choose “Use an access code instead” on the same screen." },
      greyed: {
        title: "My number is greyed out or not in the list",
        body: "Choose “Add a new phone number” and type it by hand.",
      },
      error: {
        title: "Meta shows an error",
        body: "Note the code (#…), then close Meta's window. This page shows you how to fix it.",
      },
    },
    rows: {
      opened: ["Meta's window opened", "Meta's window opens"] as Pair,
      finished: ["You finished Meta's four screens", "You finish Meta's four screens"] as Pair,
      connected: ["Meta handed your number to Eccos", "Meta hands your number to Eccos"] as Pair,
      first: ["Your first message went through", "Your first message goes through"] as Pair,
    },
    screens: {
      "business-app": "Log in, choose your business, scan the code, old chats.",
      "new-number": "Log in, choose your business, your number and name, the code.",
    },
    waits: "We cannot see inside Meta's window, so this one waits for you.",
    automatic: "Automatic. It takes a few seconds.",
    firstAfter: "One minute more. Choose what you want to do and we test it together.",
    firstBefore: "The last step. We do it together.",
  },

  connected: {
    kicker: "Connected",
    title: "Your number is connected",
    yourNumber: "Your number",
    isNow: " is now on Eccos.",
    nothingChanged: " Nothing changed on your phone.",
    stays: "Your number stays connected if you leave this page.",
    continue: "Continue",
  },

  popupFix: {
    clickIcon: "Click this icon",
    whatToDo: "What to do",
    icon: "Click the small icon of a window with a cross.",
    iconNote: "It is at the top of this window, at the right end of the bar with the web address.",
    allow: (host: string) => `Choose "Always allow pop-ups from ${host}", then Done.`,
    last: "Click the green button below.",
    noIcon:
      "Open the lock icon at the left of the address bar, then Site settings, and set Pop-ups and redirects to Allow. Then click the green button.",
    thisSite: "this site",
  },

  trouble: {
    notConnected: "Not connected",
    notYet: "Not connected yet",
    notOpened: "Meta did not open",
    notFinished: "Not finished",
    notHere: "Not connected here",
    whatToDo: "What to do",
    otherNumber: "Use a different number",
    fixedRetry: "I fixed it, open Meta again",
    tryAgain: "Try again",
    startAgain: "Start again",
    openAgain: "Open Meta again",
    noIconLink: "I don't see that icon",
    somethingElse: "Something else happened?",
    oneAtATime: (others: string) => `Meta shows one blocker at a time. Clear these now too, if they apply: ${others}.`,
    blockerNames: {
      "meta-ai": "Meta's AI agent",
      page: "a linked Facebook Page",
      unverified: "an unverified copy in another WhatsApp account",
      provider: "another WhatsApp provider",
    },

    provider: {
      title: "Another provider is still holding this number",
      body: "Meta says the number is already connected through another WhatsApp service. That is usually a chatbot, a CRM or an agency you used before. Only they can let it go.",
      steps: [
        { text: "Write to that provider and ask them to release your number from their WhatsApp account." },
        { text: "Wait for their confirmation.", note: "It can take a day or two." },
        { text: "Come back and open Meta again.", note: "Nothing is lost here." },
      ],
      copyRelease: "Copy a message you can send them",
      release:
        "Hello. We are moving our WhatsApp number to another provider. Please release it from your WhatsApp Business account, so we can connect it there. Meta reports it is still held by your business portfolio (error 3441067). Thank you.",
    },
    regularApp: {
      title: "This number is on regular WhatsApp, not WhatsApp Business",
      body: "Meta can only link the Business app. Nothing is wrong with your number. It needs one move first, and your chats come with you.",
      steps: [
        { text: "On your phone, install the app called WhatsApp Business.", note: "Its icon has a letter B." },
        { text: "Open it and sign in with this same number.", note: "Say yes when it offers to bring your chats." },
        { text: "Use it as usual for about a week.", note: "Meta asks for some normal use before it lets a number connect." },
        { text: "Come back here." },
      ],
      retry: "I moved it, try again",
    },
    pin: {
      title: "Meta asked for a six-digit PIN",
      body: 'It is the "two-step verification" PIN of your WhatsApp number. Someone set it in the past: maybe you, maybe a service you used before. It is not the code Meta sends by SMS.',
      casesLabel: "Which one is you?",
      cases: [
        { title: "I know the PIN", body: "Start again and type it when Meta asks." },
        {
          title: "I forgot it, and the number is on my phone",
          body: "Open WhatsApp Business on the phone. Go to Settings, then Account, then Two-step verification. Tap Turn off, or Change PIN. Then start again.",
        },
        {
          title: "Another service set it up",
          body: "Ask them to turn off two-step verification for your number, or to give you the PIN. If they do not answer, write to me below.",
        },
      ],
    },
    popup: {
      title: "Your browser stopped Meta's window",
      body: "Browsers block new windows to protect you. You only need to allow it once for this site. Nothing is broken.",
    },
    "meta-ai": {
      title: "Meta's AI agent is on in your WhatsApp Business app",
      body: "Meta does not let its AI agent and a connection like Eccos share a number, so you have to choose one. Turning the agent off keeps your chats and the app.",
      steps: [
        { text: "In the WhatsApp Business app, open Tools, then Meta Business Agent.", note: "It is under Tools, not under Settings." },
        { text: "Open Response settings." },
        { text: "Tap Disconnect AI.", note: "On iPhone it is called Delete your AI agent." },
        { text: "Confirm with Disconnect and delete my AI.", link: { href: META_AI_FAQ, label: "Meta's guide" } },
      ],
    },
    unverified: {
      title: "Your number sits, unverified, in another WhatsApp account",
      body: "Meta greys the number out (“Not eligible”) because an unfinished copy of it is in another WhatsApp account of your business, usually a developer test app. Removing that copy loses nothing.",
      steps: [
        { text: "Open Meta Business Settings.", link: { href: BUSINESS_SETTINGS, label: "business.facebook.com/settings" } },
        {
          text: "Go to Accounts, then WhatsApp accounts, and open the account that holds the unverified copy.",
          note: "Not the one named after your business that you use every day.",
        },
        { text: "Open the Linked WhatsApp accounts tab." },
        { text: "On your number's row, marked not verified, open the ⋯ menu and choose Unlink." },
        { text: "Open Meta again. When it lists numbers, choose “Add a new phone number” and type yours by hand." },
      ],
    },
    page: {
      title: "Your number is linked to a Facebook Page",
      body: "Meta does not connect a number that is a Facebook Page's WhatsApp number. Unlinking stops the Page's WhatsApp button and ads that open WhatsApp. Your chats and contacts stay.",
      steps: [
        { text: "If Meta's error shows a link to unlink your account, use it." },
        { text: "Otherwise, in the WhatsApp Business app: Settings, then Business tools, then Facebook & Instagram, then Remove WhatsApp (or Unlink)." },
        { text: "Open Meta again." },
      ],
      alternative:
        "Want a WhatsApp button on the Page anyway? Link a different number to the Page, or put a wa.me link with your number on it.",
    },
    pairing: {
      title: "Meta could not reach the WhatsApp Business app on your phone",
      body: "At the QR code step Meta pairs your phone with the connection. That fails when the app is closed, asleep or out of date.",
      steps: [
        { text: "Update WhatsApp Business from your phone's app store." },
        { text: "Open the app and keep it open, with the screen on, until Meta's window finishes." },
        {
          text: "Open Meta again. If the QR code does not scan, choose “Use an access code instead” on the same screen.",
          note: "Then follow Meta's steps to enter the code in the WhatsApp Business app.",
        },
      ],
    },
    login: {
      title: "Facebook did not let you in",
      body: "Meta's window starts with a Facebook login. Nothing changed on your number.",
      steps: [
        { text: "In a new tab, log in at facebook.com.", note: "If Facebook asks to confirm it is you, finish that there." },
        { text: "Come back to this tab and open Meta again." },
      ],
    },
    mistake: {
      title: "No problem, nothing changed",
      body: "Meta remembers most of what you typed. Open it again and go on where you left off.",
      steps: [] as GuideStep[],
    },
    closedQr: {
      title: "Meta's window closed at the QR code step",
      body: "Nothing changed. If the code did not scan, the same screen has another way in.",
      steps: [
        { text: "Open Meta again and go on to the QR code screen." },
        { text: "Choose “Use an access code instead”.", note: "Then follow Meta's steps to enter the code in the WhatsApp Business app." },
        {
          text: "The number is on the phone you are reading this on?",
          note: "Do it from a computer instead. A phone cannot scan its own screen.",
        },
      ],
      activity: "Meta said the number lacks activity? Use it in the WhatsApp Business app for about a week, then try again.",
    },
    picker: {
      title: "Which message did Meta show?",
      body: "Meta's window closed before the end. Nothing changed, your number works as before. Pick what you saw and we show you the fix.",
      label: "What did you see?",
      options: {
        unverified: "My number was greyed out, or Meta said “Not eligible”",
        "meta-ai": "Meta mentioned Meta AI or Meta Business Agent",
        page: "Meta said the number is linked to a Facebook Page",
        provider: "Meta said another business or provider has the number",
        pairing: "The QR code or the pairing with my phone failed",
        login: "I could not log in to Facebook",
        mistake: "I closed it by mistake",
        other: "Something else",
      },
    },
    failTitle: "The connection did not finish",
    workspaceTitle: "This number is already in your other workspace",
  },

  signupErrors,
  unknownSignupError: "Meta didn't connect the number",
  unknownSignupBody: "The Meta window was closed before a number was connected. Nothing changed. Start again when you are ready.",

  write: {
    title: "Write to me and we will fix it together",
    lead: "I'm Santi. I built Eccos and I read every message myself. You do not need the right words. Tell me what you saw.",
    label: "What happened?",
    technicalLead: "We add the technical part for you.",
    technicalRest: "Santi will see this next to your message:",
    opens: "Your email app opens with it ready.",
    send: "Send to Santi",
  },
};

export type ConnectCopy = typeof en;
