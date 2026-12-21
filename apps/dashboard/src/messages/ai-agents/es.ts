import type { AiAgentsCopy } from "./en";

export const es: AiAgentsCopy = {
  page: {
    title: "Agentes de IA",
    kicker: "Integración",
    intro:
      "Tu asistente de IA (Claude, ChatGPT, Muse, Claude Code, Codex…) puede configurar y revisar tu WhatsApp en este espacio de trabajo: conectar un número, redactar plantillas y conseguir que se aprueben, enviar una prueba y revisar tu webhook. Inicia sesión como tú y nunca puede hacer más de lo que permite tu rol.",
  },

  server: {
    title: "1. Añade el servidor",
    description:
      "Añade esta URL a tu asistente como servidor MCP o conector personalizado. La primera vez abre Eccos para que inicies sesión.",
    label: "Servidor MCP",
    copy: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },
    missing: "Esta consola no tiene la dirección de un servidor MCP. Un Eccos autoalojado ejecuta el suyo:",
    selfHost: "configura el servidor MCP",
    guides: "Guías",
    overview: "Todas las guías",
  },

  prompt: {
    title: "2. Pega este prompt",
    description: "Abre un chat nuevo con tu asistente y pégalo. Puedes cambiarlo a tu gusto.",
    text: "Usa el servidor MCP de Eccos para configurar nuestro WhatsApp. Primero llama a workspace_get y dime con palabras sencillas qué falta por hacer. Después guíame paso a paso: conectar nuestro número, crear una primera plantilla de mensaje y conseguir que se apruebe, y enviar una prueba a mi móvil. Pregúntame antes de hacer cualquier cosa que envíe un mensaje o cambie la configuración.",
    copy: { copy: "Copiar prompt", copied: "Copiado", failed: "No se pudo copiar" },
  },

  connected: {
    title: "Agentes conectados",
    description: "En Ajustes ves los agentes que has conectado a este espacio de trabajo y puedes revocarlos.",
    open: "Abrir agentes conectados",
  },
};
