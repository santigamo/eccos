import { countdown } from "../../lib/setup-window";
import type { ShellCopy } from "./en";

const units = { day: "d", hour: "h", minute: "min" };

export const es: ShellCopy = {
  skipToContent: "Saltar al contenido principal",
  console: "Consola de operador",

  nav: {
    groups: { setup: "Configuración", inbox: "Bandeja de entrada", sending: "Envíos", logs: "Registros", workspace: "Espacio de trabajo" },
    items: {
      status: "Estado",
      numbers: "Números",
      webhooks: "Webhooks",
      "api-keys": "Claves de API",
      conversations: "Conversaciones",
      templates: "Plantillas",
      broadcasts: "Difusiones",
      scheduled: "Programados",
      messages: "Mensajes",
      events: "Eventos",
      members: "Miembros",
      billing: "Facturación",
      settings: "Ajustes",
    },
    meta: { group: "En Meta", manager: "Administrador de WhatsApp", businessSettings: "Configuración del negocio" },
    locked: {
      waba: (item: string) => `${item} (antes conecta una cuenta de WhatsApp)`,
      number: (item: string) => `${item} (antes conecta un número)`,
    },
  },

  mcp: {
    label: "Asistentes de IA",
    title: "Usa Eccos desde tu IA",
    body: "Claude, ChatGPT, Muse y más",
    open: "Conectar tu IA",
  },

  rail: { collapse: "Contraer", expand: "Expandir", collapseSidebar: "Contraer la barra lateral", expandSidebar: "Expandir la barra lateral" },

  user: {
    signOut: "Cerrar sesión",
    signingOut: "Cerrando sesión…",
    theme: "Tema",
    themes: { auto: "Sistema", light: "Claro", dark: "Oscuro" },
    language: "Idioma",
  },

  breadcrumb: {
    label: "Ruta de navegación",
    workspace: (name: string) => `Espacio de trabajo: ${name}`,
    chooseWorkspace: "Elige un espacio de trabajo",
    notSelected: "Sin elegir",
    workspaces: "Espacios de trabajo",
    newWorkspace: "Nuevo espacio de trabajo",
    currentWorkspace: "Espacio de trabajo actual",
    waba: (name: string) => `Cuenta de WhatsApp Business: ${name}`,
    wabas: "Cuentas de WhatsApp Business",
    currentWaba: "Cuenta de WhatsApp Business actual",
  },

  setup: {
    label: "Inicio",
    progress: (done: number, total: number) => `${done} de ${total}`,
    hide: "Ocultar",
    steps: { workspace: "Espacio de trabajo", number: "Número", setup: "Webhook o clave de API", message: "Primer mensaje" },
    states: { done: "(hecho)", "in-progress": "(en curso)", todo: "(pendiente)" },
    activated: (left: number) => `Activado · quedan ${countdown(left, units)} para suscribirte`,
    paused: "En pausa · suscríbete para volver a enviar",
  },
};
