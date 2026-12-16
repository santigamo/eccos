import type { Playbook } from "./schema";

type Step = Playbook["steps"][number];

const REMOVE_WHATSAPP_FROM_PAGE = {
  en: ["Settings", "Business tools", "Facebook & Instagram", "Remove WhatsApp"],
  es: ["Ajustes", "Herramientas para la empresa", "Facebook e Instagram", "Quitar WhatsApp"],
  it: ["Impostazioni", "Strumenti per l'azienda", "Facebook e Instagram", "Rimuovi WhatsApp"],
  pt: ["Configurações", "Ferramentas comerciais", "Facebook e Instagram", "Remover a conta do WhatsApp"],
};

const ACCOUNT_BILLING = {
  en: ["Business Settings", "Billing and payments", "Accounts", "your WhatsApp account"],
  es: ["Configuración del negocio", "Facturación y pagos", "Cuentas", "tu cuenta de WhatsApp"],
  it: ["Impostazioni aziendali", "Fatturazione e pagamenti", "Account", "il tuo account WhatsApp"],
  pt: ["Configurações do negócio", "Cobrança e pagamentos", "Contas", "sua conta do WhatsApp"],
};

const OPEN_ACCOUNT_BILLING: Step = {
  where: "computer",
  do: "In the portfolio that owns the WhatsApp account (the diagnosis names it), open the billing of the WhatsApp account. If Meta shows that you don't have edit permission, someone with the admin and finance editor roles must do it.",
  path: ACCOUNT_BILLING,
  privacyPause: true,
};

const SET_CARD_AS_DEFAULT: Step = {
  where: "computer",
  do: "Set your own card as Default on the WhatsApp account itself: adding it as the business's payment method is not enough. It needs the admin and finance editor roles.",
  path: {
    en: ["Payment methods", "Set as default"],
    es: ["Métodos de pago", "Establecer como predeterminado"],
    it: ["Metodi di pagamento", "Imposta come predefinito"],
    pt: ["Formas de pagamento", "Definir como padrão"],
  },
};

const DO_NOT_MOVE_THE_NUMBER =
  "Do not link the WhatsApp account to another portfolio from WhatsApp accounts → Add: it moves the number, and Meta warns it may lose Meta Verified.";

/** Ordered: where two entries share a code, the first is checked first. */
export const PLAYBOOKS: readonly Playbook[] = [
  {
    id: "meta-ai",
    phase: "connect",
    triggers: { codes: ["3441060"], cues: ["connected to Meta Business Agent"] },
    explanation:
      "Meta's AI agent and a connection through the API cannot run on the same number, and Meta refuses the connection while the agent is on.",
    steps: [
      {
        where: "app",
        do: "Disconnect Meta's AI agent in the WhatsApp Business app. It is under Tools, not Settings.",
        path: {
          en: ["Tools", "Meta Business Agent", "Response settings", "Disconnect AI"],
          es: ["Herramientas", "Meta Business Agent", "Ajustes de respuesta", "Desconectar IA"],
          it: ["Strumenti", "Meta Business Agent", "Impostazioni delle risposte", "Disconnetti l'IA"],
          pt: ["Ferramentas", "Meta Business Agent", "Configurações de resposta", "Desconectar IA"],
        },
        iphone: {
          en: ["Tools", "Meta Business Agent", "Response settings", "Delete your AI agent"],
          es: ["Herramientas", "Meta Business Agent", "Configuración de respuestas", "Eliminar tu agente de IA"],
          it: ["Strumenti", "Meta Business Agent", "Impostazioni delle risposte", "Elimina il tuo agente IA"],
          pt: ["Ferramentas", "Meta Business Agent", "Configurações de resposta", "Apagar seu agente de IA"],
        },
      },
      {
        where: "app",
        do: "Confirm the disconnection.",
        path: {
          en: ["Disconnect and delete my AI"],
          es: ["Desconectar y eliminar mi IA"],
          it: ["Disconnetti ed elimina la mia IA"],
          pt: ["Desconectar e apagar a IA"],
        },
      },
    ],
    doNotTouch: ["Do not look for the agent under Settings: it is only under Tools."],
    knownDeadEnds: ["Keeping the AI agent and connecting the number: Meta allows one or the other."],
    verify: "waba-connected",
    escalate: "Meta still reports 3441060 after the agent is deleted.",
  },
  {
    id: "page",
    phase: "connect",
    triggers: { codes: ["2655123", "2655082"], cues: ["already linked to a Facebook Page"] },
    explanation:
      "The number is linked as the WhatsApp of a Facebook Page, and Meta refuses a number that is tied to another of its products.",
    steps: [
      {
        where: "app",
        do: "Remove WhatsApp from the Facebook Page. If Meta's error shows an unlink link, that works too. The Page's WhatsApp button and ads that open WhatsApp stop working; chats stay.",
        path: REMOVE_WHATSAPP_FROM_PAGE,
      },
    ],
    doNotTouch: [
      "Do not link the number to a Facebook Page again once it is connected: Meta can cut the partner access and webhooks stop. Use another number or a wa.me link on the Page.",
    ],
    knownDeadEnds: ["Keeping the Page's WhatsApp button on this same number."],
    verify: "waba-connected",
    escalate: "Meta still reports the Page after WhatsApp is removed from it.",
  },
  {
    id: "provider",
    phase: "connect",
    triggers: {
      codes: ["3441067"],
      cues: ["number is in a WhatsApp Business account of a portfolio you don't manage"],
    },
    explanation:
      "Another provider's business portfolio (a chatbot, CRM or agency) still holds the number, and only that provider can release it.",
    steps: [
      {
        where: "computer",
        do: "Ask the previous provider to release the number, with the message the console offers to copy. It takes a day or two.",
      },
      {
        where: "meta",
        do: "Once they confirm, open Meta's window again from the console.",
      },
    ],
    doNotTouch: ["Do not retry the connection until the provider confirms the release: Meta refuses it every time."],
    knownDeadEnds: ["Releasing the number from your own Business Settings: it is in a portfolio you do not manage."],
    verify: "waba-connected",
    escalate: "The previous provider has not answered after two working days, or the customer does not know who it is.",
  },
  {
    id: "unverified",
    phase: "connect",
    triggers: {
      codes: ["2655122"],
      cues: ["number greyed out", "Not eligible: cannot be shared with the app"],
    },
    explanation:
      "An unverified copy of the number sits in another WhatsApp account of the customer's business, often a developer test app, and Meta will not share it.",
    steps: [
      {
        where: "computer",
        do: "In Business Settings, open the other WhatsApp account, find the row marked unverified, and unlink it from the three-dot menu.",
        path: {
          en: ["WhatsApp accounts", "Your test account", "Linked WhatsApp accounts", "Unlink"],
          es: ["Cuentas de WhatsApp", "Tu cuenta de prueba", "Linked WhatsApp accounts", "Desvincular"],
          it: ["Account WhatsApp", "Il tuo account di prova", "Linked WhatsApp accounts", "Scollega"],
          pt: ["Contas do WhatsApp", "Sua conta de teste", "Linked WhatsApp accounts", "Desvincular"],
        },
      },
      {
        where: "meta",
        do: "Open Meta's window again and, when it lists numbers, add the number by hand.",
        path: {
          en: ["Add a new phone number"],
          es: ["Añadir un número nuevo"],
          it: ["Inserisci un nuovo numero"],
          pt: ["Adicionar um novo número"],
        },
      },
    ],
    doNotTouch: [
      "Do not delete test numbers: unlinking the unverified row is enough.",
      "Do not change anything in the WhatsApp Business app on the phone.",
    ],
    knownDeadEnds: ["Picking the greyed-out number from Meta's list: it stays disabled."],
    verify: "waba-connected",
    escalate: "The number is still greyed out or not eligible after the unverified row is unlinked.",
  },
  {
    id: "qr",
    phase: "connect",
    triggers: {
      codes: ["4563004", "closed-at-qr"],
      cues: ["Import contacts and chat history", "QR code that does not scan"],
    },
    explanation:
      "Meta asks the WhatsApp Business app to confirm the import of contacts and chats; the QR sometimes fails, and an access code does the same.",
    steps: [
      {
        where: "meta",
        do: "Choose the access code instead of the QR, and keep WhatsApp Business open on the phone.",
        path: {
          en: ["Use an access code instead"],
          es: ["Usar un código de acceso"],
          it: ["Usa un codice di accesso"],
          pt: ["Usar um código de acesso"],
        },
      },
    ],
    doNotTouch: ["Do not do it from the phone that has the number: use a computer."],
    knownDeadEnds: ["A number Meta says lacks activity: it needs about a week of normal use in the app first."],
    verify: "waba-connected",
    escalate: "Neither the QR nor the access code works.",
  },
  {
    id: "login",
    phase: "connect",
    triggers: { codes: ["login-stuck"], cues: ["Facebook login page inside Meta's window"] },
    explanation: "Meta's window needs a Facebook session in the same browser before it can show the steps.",
    steps: [
      { where: "computer", do: "Log in at facebook.com in this same browser.", privacyPause: true },
      { where: "meta", do: "Come back and open Meta's window again from the console." },
    ],
    doNotTouch: [],
    knownDeadEnds: [],
    verify: "waba-connected",
    escalate: "The customer cannot log in to Facebook at all, or the account is restricted.",
  },
  {
    id: "pin",
    phase: "connect",
    triggers: { codes: ["3441075"], cues: ["six-digit PIN"] },
    explanation:
      "Two-step verification is on for the number, and Meta asks for its six-digit PIN, which is not the SMS code.",
    steps: [
      {
        where: "app",
        do: "Turn off two-step verification. If another service set it, ask them to turn it off or to give you the PIN.",
        path: {
          en: ["Settings", "Account", "Two-step verification", "Turn off"],
          es: ["Ajustes", "Cuenta", "Verificación en dos pasos", "Desactivar"],
          it: ["Impostazioni", "Account", "Verifica in due passaggi", "Disattiva"],
          pt: ["Configurações", "Conta", "Verificação em duas etapas", "Desativar"],
        },
      },
    ],
    doNotTouch: ["Do not type the SMS code where Meta asks for the PIN."],
    knownDeadEnds: [],
    verify: "waba-connected",
    escalate: "Nobody knows the PIN and the service that set it does not answer.",
  },
  {
    id: "regular-app",
    phase: "connect",
    triggers: { codes: ["3441069"], cues: ["number is on the regular WhatsApp app"] },
    explanation: "Only a number on the WhatsApp Business app can stay on the phone while it is connected to the API.",
    steps: [
      {
        where: "app",
        do: "Install WhatsApp Business, sign in with the same number and bring the chats across.",
      },
    ],
    doNotTouch: [],
    knownDeadEnds: ["Connecting right after the move: Meta often wants about a week of normal use first."],
    verify: "waba-connected",
    escalate: "Meta still refuses the number after a week on WhatsApp Business.",
  },
  {
    id: "popup",
    phase: "connect",
    triggers: { codes: ["popup-blocked"], cues: ["blocked pop-up icon in the address bar"] },
    explanation: "The browser blocked the window Meta opens for the connection.",
    steps: [
      {
        where: "computer",
        do: "Allow pop-ups for the console, once. No icon? Open the lock at the left of the address bar, then the site settings.",
        path: {
          en: ["Blocked pop-up icon", "Always allow", "Done"],
          es: ["Icono de ventana bloqueada", "Permitir siempre", "Hecho"],
          it: ["Icona popup bloccato", "Consenti sempre", "Fine"],
          pt: ["Ícone de pop-up bloqueado", "Sempre permitir", "Concluído"],
        },
      },
    ],
    doNotTouch: [],
    knownDeadEnds: [],
    verify: "waba-connected",
    escalate: "Meta's window still does not open with pop-ups allowed.",
  },
  {
    id: "portfolio-limit",
    phase: "connect",
    triggers: { codes: ["1690114"], cues: ["cannot create another business portfolio"] },
    explanation: "Meta limits how many business portfolios one person can create.",
    steps: [
      { where: "meta", do: "When Meta asks for the business portfolio, pick an existing one." },
      {
        where: "computer",
        do: "If none fits, delete an unused portfolio in Business Settings. The deletion takes 24 hours to become final.",
        path: {
          en: ["Business Settings"],
          es: ["Configuración del negocio"],
          it: ["Impostazioni aziendali"],
          pt: ["Configurações do negócio"],
        },
      },
    ],
    doNotTouch: ["Do not delete a portfolio that holds a WhatsApp account or ads in use."],
    knownDeadEnds: ["Creating a new portfolio from Meta's window."],
    verify: "waba-connected",
    escalate: "No existing portfolio can be used and none can be deleted.",
  },
  {
    id: "credit-line",
    phase: "after-connect",
    triggers: {
      codes: ["10", "2593184"],
      cues: ["sending fails with Application does not have permission", "credit line allocated from a previous provider"],
    },
    explanation:
      "When sends fail, a previous provider's credit line is often still attached to the WhatsApp account, and while it is there Meta will not use the customer's own card.",
    steps: [
      {
        where: "computer",
        do: "In the portfolio that owns the WhatsApp account, find the credit line allocated from the previous provider. Go on only if it shows as revoked (Access removed); if not, the previous provider must revoke it first. Without the finance editor role the page can look empty: that proves nothing.",
        path: {
          en: ["Business Settings", "Billing and payments", "Credit lines"],
          es: ["Configuración del negocio", "Facturación y pagos", "Líneas de crédito"],
          it: ["Impostazioni aziendali", "Fatturazione e pagamenti", "Linee di credito"],
          pt: ["Configurações do negócio", "Cobrança e pagamentos", "Linhas de crédito"],
        },
      },
      { ...OPEN_ACCOUNT_BILLING, do: `Once the line shows as revoked, go on. ${OPEN_ACCOUNT_BILLING.do}` },
      SET_CARD_AS_DEFAULT,
    ],
    doNotTouch: [
      "Do not try to remove the previous provider's credit line yourself: customers cannot, even as finance editor. Set your own card as default instead.",
      "Do not delete the old WhatsApp account before a new one works.",
      DO_NOT_MOVE_THE_NUMBER,
    ],
    knownDeadEnds: [
      "Adding another card while the line is attached: Meta ignores it.",
      "Cards that sit on an ad account: they do not pay for WhatsApp.",
      "Creating a new WhatsApp account in the same portfolio: in coexistence Meta reuses the app's account.",
      "Moving to a new portfolio: sending stops being refused but deliveries still fail with code 10.",
      "Error 10 on the coexistence syncs (contacts and history): the credit line neither causes it nor clears it.",
    ],
    verify: "send-ok",
    escalate: "The line is not revoked and the previous provider does not act, or Set as default is not offered.",
    unverifiedLocales: ["it", "pt"],
  },
  {
    id: "spam-restriction",
    phase: "after-connect",
    triggers: {
      codes: ["131005"],
      cues: ["Your account is restricted right now", "restriction countdown in the WhatsApp Business app"],
    },
    explanation:
      "Many identical messages sent in a burst from the WhatsApp Business app make WhatsApp restrict the account for 24 hours; it lifts by itself.",
    steps: [
      {
        where: "app",
        do: "Look for the restriction notice and its countdown in the WhatsApp Business app, and wait until it ends.",
      },
    ],
    doNotTouch: [
      "Do not change billing or reconnect the number: the restriction lifts by itself.",
      "Do not send bursts of identical messages from the app again.",
    ],
    knownDeadEnds: [],
    verify: "send-ok",
    escalate:
      "Sending still fails with 131005 after the countdown ends, or the app shows no restriction: check previous-partner-billing.",
  },
  {
    id: "previous-partner-billing",
    phase: "after-connect",
    triggers: { codes: ["131005"], cues: ["Access denied", "no restriction shown in the WhatsApp Business app"] },
    explanation:
      "The account's payment method is still tied to the previous partner, so Meta denies sending even though nothing is restricted in the app.",
    steps: [OPEN_ACCOUNT_BILLING, SET_CARD_AS_DEFAULT],
    doNotTouch: [
      "Do not reconnect to change the token's scopes: they are not the cause.",
      "Do not try to remove the previous partner's billing yourself. Set your own card as default instead.",
      DO_NOT_MOVE_THE_NUMBER,
    ],
    knownDeadEnds: [
      "Adding the card as the business's payment method without setting it as Default on the WhatsApp account: sends keep failing.",
      "Cards that sit on an ad account: they do not pay for WhatsApp.",
      "Looking in another portfolio of the same customer: its WhatsApp accounts and Credit lines are empty. Only the one that owns the WhatsApp account counts.",
      "An empty Credit lines page while Meta shows that you don't have edit permission: it proves nothing.",
    ],
    verify: "send-ok",
    escalate:
      "Set as default does not take: Meta says it usually means unpaid invoices on the previous partner's line, which only that partner can settle.",
  },
  {
    id: "payment-method",
    phase: "after-connect",
    triggers: { codes: ["131042"], cues: ["Payment method issue"] },
    explanation: "Meta could not charge the payment method of the WhatsApp account, sometimes on its verification charge.",
    steps: [
      OPEN_ACCOUNT_BILLING,
      {
        where: "computer",
        do: "Add a valid card, or fix the one that failed.",
        path: {
          en: ["Payment methods"],
          es: ["Métodos de pago"],
          it: ["Metodi di pagamento"],
          pt: ["Formas de pagamento"],
        },
      },
    ],
    doNotTouch: ["Do not retry the same card that failed the verification charge: try another one."],
    knownDeadEnds: [],
    verify: "send-ok",
    escalate: "Every card fails.",
  },
  {
    id: "restricted",
    phase: "after-connect",
    triggers: { codes: ["131031", "368"], cues: ["Account locked by Meta", "Meta restricted this WhatsApp account"] },
    explanation: "Meta locked or restricted the WhatsApp account, usually for a policy or quality issue, and refuses its sends.",
    steps: [
      {
        where: "computer",
        do: "Read the restriction, and request a review if it is wrong.",
        path: {
          en: ["WhatsApp Manager", "Account quality"],
          es: ["Administrador de WhatsApp", "Calidad de la cuenta"],
          it: ["WhatsApp Manager", "Qualità dell'account"],
          pt: ["Gerenciador do WhatsApp", "Qualidade da conta"],
        },
      },
    ],
    doNotTouch: ["Do not move the number to another account or provider to get around it."],
    knownDeadEnds: [],
    verify: "send-ok",
    escalate: "Meta rejects the review, or Account quality shows no way to request one.",
  },
  {
    id: "stuck-partner",
    phase: "after-connect",
    triggers: {
      codes: ["webhooks-stopped"],
      cues: [
        "WhatsApp account Offline",
        "partner with 0 assets",
        "This account has already been assigned the maximum number of partners",
        "Assets can't be assigned",
      ],
    },
    explanation:
      "Linking the number to a Facebook Page after connecting can make Meta split the account and leave Eccos's partner access stuck, so webhooks stop while everything looks subscribed.",
    steps: [
      {
        where: "app",
        do: "Only if the number is still linked to the Facebook Page: remove WhatsApp from the Page first, or connecting again fails with 2655123.",
        path: REMOVE_WHATSAPP_FROM_PAGE,
      },
      {
        where: "computer",
        do: "Remove Eccos from the partners of your business portfolio.",
        path: {
          en: ["Business Settings", "Users", "Partners", "Eccos"],
          es: ["Configuración del negocio", "Usuarios", "Socios", "Eccos"],
          it: ["Impostazioni aziendali", "Utenti", "Partner", "Eccos"],
          pt: ["Configurações do negócio", "Usuários", "Parceiros", "Eccos"],
        },
      },
      { where: "computer", do: "Wait about five minutes." },
      { where: "meta", do: "Connect again from the Eccos console, through Meta's window." },
      // Eccos verifies with an event received since the new connection; a quiet number has none.
      { where: "app", do: "Send a WhatsApp message to your business number from another phone, then press Done." },
    ],
    doNotTouch: [
      "Do not reset subscribed_apps: it already looks right and does not bring webhooks back.",
      "Do not repeat the signup without removing the partner first.",
      "Do not assign the assets to Eccos by hand.",
      "Do not link the number to a Facebook Page again.",
    ],
    knownDeadEnds: ["Assigning the partner to the split accounts: Meta says the maximum is reached."],
    verify: "webhook-ok",
    escalate: "No webhooks arrive ten minutes after connecting again.",
    unverifiedLocales: ["es", "it", "pt"],
  },
];
