import { countdown } from "../../lib/setup-window";
import type { ShellCopy } from "./en";

const units = { day: "d", hour: "h", minute: "min" };

export const pt: ShellCopy = {
  skipToContent: "Pular para o conteúdo principal",
  console: "Console do operador",

  nav: {
    groups: { setup: "Configuração", inbox: "Caixa de entrada", sending: "Envios", logs: "Registros", workspace: "Espaço de trabalho" },
    items: {
      status: "Status",
      numbers: "Números",
      webhooks: "Webhooks",
      "api-keys": "Chaves de API",
      conversations: "Conversas",
      templates: "Modelos",
      broadcasts: "Transmissões",
      scheduled: "Agendados",
      messages: "Mensagens",
      events: "Eventos",
      members: "Membros",
      billing: "Cobrança",
      settings: "Configurações",
    },
    meta: { group: "Na Meta", manager: "Gerenciador do WhatsApp", businessSettings: "Configurações do negócio" },
    locked: {
      waba: (item: string) => `${item} (conecte uma conta do WhatsApp primeiro)`,
      number: (item: string) => `${item} (conecte um número primeiro)`,
    },
  },

  mcp: {
    label: "Assistentes de IA",
    title: "Use o Eccos pela sua IA",
    body: "Claude, ChatGPT, Muse e mais",
    open: "Conectar sua IA",
  },

  rail: { collapse: "Recolher", expand: "Expandir", collapseSidebar: "Recolher a barra lateral", expandSidebar: "Expandir a barra lateral" },

  user: {
    signOut: "Sair",
    signingOut: "Saindo…",
    theme: "Tema",
    themes: { auto: "Sistema", light: "Claro", dark: "Escuro" },
    language: "Idioma",
  },

  breadcrumb: {
    label: "Navegação estrutural",
    workspace: (name: string) => `Espaço de trabalho: ${name}`,
    chooseWorkspace: "Escolha um espaço de trabalho",
    notSelected: "Nenhum escolhido",
    workspaces: "Espaços de trabalho",
    newWorkspace: "Novo espaço de trabalho",
    currentWorkspace: "Espaço de trabalho atual",
    waba: (name: string) => `Conta do WhatsApp Business: ${name}`,
    wabas: "Contas do WhatsApp Business",
    currentWaba: "Conta do WhatsApp Business atual",
  },

  setup: {
    label: "Início",
    progress: (done: number, total: number) => `${done} de ${total}`,
    hide: "Ocultar",
    steps: { workspace: "Espaço de trabalho", number: "Número", setup: "Webhook ou chave de API", message: "Primeira mensagem" },
    states: { done: "(feito)", "in-progress": "(em andamento)", todo: "(pendente)" },
    activated: (left: number) => `Ativado · faltam ${countdown(left, units)} para assinar`,
    paused: "Pausado · assine para voltar a enviar",
  },
};
