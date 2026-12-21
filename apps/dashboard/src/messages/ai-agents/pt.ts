import type { AiAgentsCopy } from "./en";

export const pt: AiAgentsCopy = {
  page: {
    title: "Agentes de IA",
    kicker: "Integração",
    intro:
      "Seu assistente de IA (Claude, ChatGPT, Muse, Claude Code, Codex…) pode configurar e verificar seu WhatsApp neste espaço de trabalho: conectar um número, escrever modelos e conseguir a aprovação deles, enviar um teste, verificar seu webhook. Ele entra como você e nunca pode fazer mais do que sua função permite.",
  },

  server: {
    title: "1. Adicione o servidor",
    description:
      "Adicione esta URL ao seu assistente como servidor MCP ou conector personalizado. Na primeira vez, ele abre o Eccos para você entrar.",
    label: "Servidor MCP",
    copy: { copy: "Copiar", copied: "Copiado", failed: "Falha ao copiar" },
    missing: "Este console não tem o endereço de um servidor MCP. Um Eccos auto-hospedado roda o seu próprio:",
    selfHost: "configure o servidor MCP",
    guides: "Guias",
    overview: "Todos os guias",
  },

  prompt: {
    title: "2. Cole este prompt",
    description: "Abra um chat novo com seu assistente e cole. Você pode mudar o que quiser.",
    text: "Use o servidor MCP do Eccos para configurar nosso WhatsApp. Primeiro chame workspace_get e me diga em palavras simples o que falta fazer. Depois me guie um passo de cada vez: conectar nosso número, criar um primeiro modelo de mensagem e conseguir a aprovação dele, e enviar um teste para o meu celular. Me pergunte antes de qualquer coisa que envie uma mensagem ou mude a configuração.",
    copy: { copy: "Copiar prompt", copied: "Copiado", failed: "Falha ao copiar" },
  },

  connected: {
    title: "Agentes conectados",
    description: "Em Configurações você vê os agentes que conectou a este espaço de trabalho e pode revogá-los.",
    open: "Abrir agentes conectados",
  },
};
