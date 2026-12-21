import { countdown } from "../../lib/setup-window";
import type { ShellCopy } from "./en";

const units = { day: "g", hour: "h", minute: "min" };

export const it: ShellCopy = {
  skipToContent: "Vai al contenuto principale",
  console: "Console operatore",

  nav: {
    groups: { setup: "Configurazione", inbox: "Posta in arrivo", sending: "Invii", logs: "Log", workspace: "Spazio di lavoro" },
    items: {
      status: "Stato",
      numbers: "Numeri",
      webhooks: "Webhook",
      "api-keys": "Chiavi API",
      conversations: "Conversazioni",
      templates: "Modelli",
      broadcasts: "Invii di massa",
      scheduled: "Programmati",
      messages: "Messaggi",
      events: "Eventi",
      members: "Membri",
      billing: "Fatturazione",
      settings: "Impostazioni",
    },
    meta: { group: "In Meta", manager: "WhatsApp Manager", businessSettings: "Impostazioni aziendali" },
    locked: {
      waba: (item: string) => `${item} (prima collega un account WhatsApp)`,
      number: (item: string) => `${item} (prima collega un numero)`,
    },
  },

  mcp: {
    label: "Assistenti IA",
    title: "Usa Eccos dalla tua IA",
    body: "Claude, ChatGPT, Muse e altri",
    open: "Collega la tua IA",
  },

  rail: { collapse: "Comprimi", expand: "Espandi", collapseSidebar: "Comprimi la barra laterale", expandSidebar: "Espandi la barra laterale" },

  user: {
    signOut: "Esci",
    signingOut: "Uscita in corso…",
    theme: "Tema",
    themes: { auto: "Sistema", light: "Chiaro", dark: "Scuro" },
    language: "Lingua",
  },

  breadcrumb: {
    label: "Percorso",
    workspace: (name: string) => `Spazio di lavoro: ${name}`,
    chooseWorkspace: "Scegli uno spazio di lavoro",
    notSelected: "Nessuno scelto",
    workspaces: "Spazi di lavoro",
    newWorkspace: "Nuovo spazio di lavoro",
    currentWorkspace: "Spazio di lavoro attuale",
    waba: (name: string) => `Account WhatsApp Business: ${name}`,
    wabas: "Account WhatsApp Business",
    currentWaba: "Account WhatsApp Business attuale",
  },

  setup: {
    label: "Avvio",
    progress: (done: number, total: number) => `${done} di ${total}`,
    hide: "Nascondi",
    steps: { workspace: "Spazio di lavoro", number: "Numero", setup: "Webhook o chiave API", message: "Primo messaggio" },
    states: { done: "(fatto)", "in-progress": "(in corso)", todo: "(da fare)" },
    activated: (left: number) => `Attivato · mancano ${countdown(left, units)} per abbonarti`,
    paused: "In pausa · abbonati per tornare a inviare",
  },
};
