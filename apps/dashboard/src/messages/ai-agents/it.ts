import type { AiAgentsCopy } from "./en";

export const it: AiAgentsCopy = {
  page: {
    title: "Agenti IA",
    kicker: "Integrazione",
    intro:
      "Il tuo assistente IA (Claude, ChatGPT, Muse, Claude Code, Codex…) può configurare e controllare il tuo WhatsApp in questo spazio di lavoro: collegare un numero, scrivere modelli e farli approvare, inviare un test, controllare il webhook. Accede come te e non può mai fare più di quanto consente il tuo ruolo.",
  },

  server: {
    title: "1. Aggiungi il server",
    description:
      "Aggiungi questo URL al tuo assistente come server MCP o connettore personalizzato. La prima volta apre Eccos per farti accedere.",
    label: "Server MCP",
    copy: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
    missing: "Questa console non ha l'indirizzo di un server MCP. Un Eccos self-hosted ne esegue uno proprio:",
    selfHost: "configura il server MCP",
    guides: "Guide",
    overview: "Tutte le guide",
  },

  prompt: {
    title: "2. Incolla questo prompt",
    description: "Apri una nuova chat con il tuo assistente e incollalo. Puoi modificarlo come vuoi.",
    text: "Usa il server MCP di Eccos per configurare il nostro WhatsApp. Prima chiama workspace_get e dimmi con parole semplici cosa resta da fare. Poi guidami un passo alla volta: collegare il nostro numero, creare un primo modello di messaggio e farlo approvare, e inviare un test al mio telefono. Chiedimi conferma prima di qualsiasi cosa che invii un messaggio o cambi la configurazione.",
    copy: { copy: "Copia prompt", copied: "Copiato", failed: "Copia non riuscita" },
  },

  connected: {
    title: "Agenti collegati",
    description: "In Impostazioni vedi gli agenti che hai collegato a questo spazio di lavoro e puoi revocarli.",
    open: "Apri agenti collegati",
  },
};
