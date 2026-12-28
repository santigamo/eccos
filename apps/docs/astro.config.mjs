import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import starlightLinksValidator from "starlight-links-validator";
import starlightLlmsTxt from "starlight-llms-txt";

// Same Umami website and `?nostats` opt-out as eccos.chat (apps/site/src/layouts/SiteLayout.astro).
const OPT_OUT = `(function(){try{var m=/[?&]nostats(?:=([^&]*))?(?=&|$)/.exec(location.search);if(!m)return;if(m[1]==="0"||m[1]==="false")localStorage.removeItem("umami.disabled");else localStorage.setItem("umami.disabled","1")}catch(e){}})();`;

export default defineConfig({
  site: "https://docs.eccos.chat",
  output: "static",
  trailingSlash: "never",
  build: { format: "directory" },
  integrations: [
    starlight({
      title: "Eccos Docs",
      description:
        "Documentation for the Eccos Cloud API: send WhatsApp messages over HTTP and receive messages and delivery statuses on your own webhook.",
      favicon: "/assets/favicon.svg",
      head: [
        { tag: "link", attrs: { rel: "icon", href: "/assets/favicon-32.png", sizes: "32x32", type: "image/png" } },
        {
          tag: "link",
          attrs: { rel: "preload", href: "/assets/fonts/InterVariable.woff2", as: "font", type: "font/woff2", crossorigin: "" },
        },
        { tag: "script", content: OPT_OUT },
        {
          tag: "script",
          attrs: {
            defer: true,
            src: "https://analytics.imsanti.dev/script.js",
            "data-website-id": "907a5d9e-193a-43d7-a84e-cc73aba4df99",
            "data-domains": "docs.eccos.chat",
            "data-do-not-track": "true",
          },
        },
      ],
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/santigamo/eccos" }],
      editLink: { baseUrl: "https://github.com/santigamo/eccos/edit/main/apps/docs/" },
      customCss: ["./src/styles/brand.css"],
      components: { SiteTitle: "./src/components/SiteTitle.astro" },
      plugins: [
        starlightLinksValidator(),
        starlightLlmsTxt({
          projectName: "Eccos Cloud API",
          description:
            "Eccos is an open-source WhatsApp gateway on the official Meta Cloud API. These docs cover the hosted Eccos Cloud HTTP API: authentication, sending messages, idempotency, errors and rate limits, bulk sending, webhooks and the event reference, a guide to put WhatsApp in your own CRM on Supabase, an adapter that puts eve and Chat SDK agents on a WhatsApp number, a guide for platforms that connect their own customers' numbers, the MCP server that lets an AI assistant set up and check an account, plus troubleshooting for the Meta errors shown when connecting a WhatsApp Business app number (coexistence).",
        }),
      ],
      sidebar: [
        {
          label: "Start",
          items: [
            { label: "Overview", slug: "" },
            { slug: "authentication" },
            { slug: "connect-troubleshooting" },
            { slug: "wabas" },
          ],
        },
        {
          label: "Send",
          items: [
            { slug: "sending-messages" },
            { slug: "idempotency" },
            { slug: "bulk-sending" },
            { slug: "scheduled-sends" },
            { slug: "errors-and-rate-limits" },
          ],
        },
        { label: "Receive", items: [{ slug: "webhooks" }, { slug: "event-reference" }] },
        { label: "Guides", items: [{ label: "Your own CRM with Supabase", slug: "supabase" }] },
        { label: "Data", items: [{ slug: "data-endpoints" }, { slug: "relay-only" }] },
        { label: "Platforms", items: [{ slug: "platforms" }, { slug: "connect-sessions" }] },
        {
          label: "AI agents",
          items: [
            { label: "Agents with eve and Chat SDK", slug: "eve" },
            {
              label: "MCP",
              items: [
                { label: "Overview", slug: "mcp" },
                { label: "Claude", slug: "mcp/claude-ai" },
                { label: "ChatGPT", slug: "mcp/chatgpt" },
                { label: "Muse", slug: "mcp/muse" },
                { label: "Claude Code", slug: "mcp/claude-code" },
                { label: "Codex", slug: "mcp/codex" },
              ],
            },
          ],
        },
      ],
    }),
  ],
});
