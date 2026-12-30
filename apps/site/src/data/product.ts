/**
 * The product facts and the per-language copy the site quotes more than once.
 * Facts live in ./facts, the shapes in ./types, and each new language's own
 * copy in ./locales; this module is the one place the FAQ band, the JSON-LD
 * and /llms.txt read them from.
 */
import { first, extra, mid, high, beyond, MARKET, PRICING, monthlyPrice } from "./facts";
import { it } from "./locales/it";
import { pt } from "./locales/pt";
import type { Copy, Locale } from "./types";

export * from "./facts";
export type { Copy, Locale } from "./types";

export const COPY: Record<Locale, Copy> = {
  it: it.copy,
  pt: pt.copy,
  en: {
    definition:
      `Eccos is an open-source (MIT) WhatsApp gateway on the official WhatsApp Business API (Meta's Cloud API): it connects one or fifty numbers — yours or your clients' — relays every event between Meta and your systems, and is priced per connected number, from ${first.monthly} € a month, with no per-message fee or markup.`,
    features: [
      "Built on Meta's official WhatsApp Cloud API — no WhatsApp Web automation, no ban risk",
      "Coexistence: the business keeps answering from the phone while the API sends and receives on the same number",
      "Normalized inbound messages and delivery statuses forwarded to your backend, HMAC-signed and retried with exponential backoff",
      "Send messages, templates and media through a small, stable HTTP surface",
      "Embedded Signup onboarding so each business connects its own number",
      "Operator console for status, message and event logs, and the forwarding queue",
      "Per-number GDPR erasure endpoint",
      "MCP server at https://mcp.eccos.chat/mcp, also in Claude's connectors directory: Claude, ChatGPT, Muse, Claude Code or Codex set up and check WhatsApp for you, signed in as you and limited to your role",
      "Runs entirely on Cloudflare Workers + Durable Objects, or as a smaller one-number gateway in a single Bun binary or Docker — no external database or queue",
      "MIT-licensed and self-hostable: your Meta app, your token, your infrastructure",
    ],
    isNot: [
      "Eccos is not a message reseller: it never meters or marks up messages, and Meta bills each business directly for the messages it charges for.",
      "Eccos does not use WhatsApp Web or any reverse-engineered client, unlike Evolution API, WAHA or OpenWA. It calls Meta's official Cloud API.",
      "Eccos is not a chatbot builder and has no visual flow editor: it is a gateway, and your application owns the conversation logic.",
      "Eccos is not a CRM or a helpdesk. The console has an inbox where a workspace reads its conversations and replies or reacts to them, but there are no tickets, assignments or customer records: that logic belongs to your application.",
      "Eccos is an independent project, not affiliated with, endorsed by or sponsored by Meta Platforms.",
    ],
    faq: [
      {
        q: "Can my WhatsApp number get banned for using Eccos?",
        a: "No. Eccos runs on Meta's official WhatsApp Cloud API, not on WhatsApp Web automation, so there is no reverse-engineered session for WhatsApp's anti-abuse systems to detect. That is the difference from unofficial gateways such as Evolution API, WAHA or OpenWA, which drive a reverse-engineered client and carry a real risk of restriction.",
      },
      {
        q: "What is coexistence, and does Eccos support it?",
        a: "Coexistence lets a business keep answering from the WhatsApp Business app on the phone while the same number also sends and receives through the Cloud API. Eccos supports it and forwards the staff's manual replies to your backend as echo events, so your system sees the whole conversation and not just what it sent.",
      },
      {
        q: "What does Eccos cost, and what do I pay Meta?",
        a: `Eccos Cloud is priced per connected number: ${first.monthly} € a month for the first number, +${extra.monthly} € for numbers 2 to 5, ${mid.monthly} € flat for 6 to 15, ${high.monthly} € flat for 16 to 50 and +${beyond.plusPerNumber} € per number past 50, VAT not included. Messages are unlimited on every plan and Eccos never meters them; Meta charges each business directly for the messages it charges for, with that business's own payment method. You sign up and connect your first number with no card, and pay only once it works: when its first message is delivered or your software receives its first message. From then you have ${PRICING.setupWindowHours} hours to finish setting up and subscribe. If it never works, you never pay. A number that has not started working ${PRICING.unstartedPauseDays} days after you connect it is paused, with a warning two days before. A second number needs the subscription, and you can cancel at any time, effective at the end of the period. Payment and invoices are handled by Creem, the merchant of record. Self-hosting is free under the MIT licence.`,
      },
      {
        q: "Is Eccos an official WhatsApp Business API provider?",
        a: "Eccos Cloud is a Meta-verified Tech Provider: Meta has verified the business and approved the Eccos app in App Review, and every number connects through Meta's Embedded Signup to the official WhatsApp Business API (the Cloud API). Eccos is not a Solution Partner (BSP) and does not resell messages: Meta bills each business directly.",
      },
      {
        q: "How does Eccos pricing compare with Twilio, 360dialog or calling the Cloud API directly?",
        a: `List prices read on ${MARKET.verified}: Twilio charges $${MARKET.twilio.perMessageUsd} per message, inbound or outbound, on top of Meta's fees; 360dialog charges ${MARKET.dialog360.perNumberEur} € per number a month with no message markup; Eccos Cloud charges ${first.monthly} € a month for the first number and ${monthlyPrice(10)} € for ten, with no per-message fee. Calling Meta's Cloud API directly has no provider fee, but you build onboarding, webhooks, retries and storage yourself, which is what self-hosted Eccos gives you for free. The full table is at https://eccos.chat/en/pricing.`,
      },
      {
        q: "Can I self-host Eccos, or move from Eccos Cloud to my own server?",
        a: "Yes, both. Eccos is MIT-licensed, with no external database or queue. You get all of it on Cloudflare Workers with Durable Objects; the Bun binary, also in Docker, is a smaller gateway for one number that sends, receives and forwards, with no console. Moving off Eccos Cloud is documented step by step at https://eccos.chat/migrate, including what cannot be exported.",
      },
      {
        q: "Do you store my messages?",
        a: "On Eccos Cloud, conversation history is kept forever by default, or for a window you set between 30 and 3650 days. Media files are kept with their messages. The short forwarding buffer deletes message content after 30 days by default; the operator configures it between 7 and 90 days. Storage is pinned to Cloudflare's European jurisdiction. Data is never cross-referenced between businesses, never sold or shared with data brokers, and never used for advertising or to train models; per-number erasure is available through the API. Self-hosted, none of it reaches us at all.",
      },
      {
        q: "Do I need my own Meta app, or to become a Tech Provider?",
        a: "Self-hosting, you bring your own Meta app and WhatsApp Business Account, and Eccos holds those credentials so your apps only talk to its HTTP surface. On Eccos Cloud you do not: Meta has reviewed and approved the Eccos app, so a business connects its own number through Embedded Signup without becoming a Tech Provider itself.",
      },
    ],
    offerDescription:
      "Eccos Cloud, per connected number per month: 5 € for the first number, messages unlimited. Self-hosting is free under the MIT licence.",
    unitText: "connected number",
  },
  es: {
    definition:
      `Eccos es un gateway de WhatsApp de código abierto (MIT) sobre la API oficial de WhatsApp Business (la Cloud API de Meta): conecta uno o cincuenta números —tuyos o de tus clientes—, retransmite todos los eventos entre Meta y tus sistemas y se cobra por número conectado, desde ${first.monthly} € al mes, sin tarifa ni recargo por mensaje.`,
    features: [
      "Sobre la API Cloud oficial de Meta: sin automatización de WhatsApp Web y sin riesgo de baneo",
      "Coexistence: la empresa sigue respondiendo desde el teléfono mientras la API envía y recibe en el mismo número",
      "Mensajes entrantes y estados de entrega normalizados y reenviados a tu backend, firmados con HMAC y reintentados con retroceso exponencial",
      "Envío de mensajes, plantillas y multimedia por una superficie HTTP pequeña y estable",
      "Alta con Embedded Signup para que cada empresa conecte su propio número",
      "Consola de operador con estado, registros de mensajes y eventos, y la cola de reenvío",
      "Borrado por número para el artículo 17 del RGPD",
      "Servidor MCP en https://mcp.eccos.chat/mcp, también en el directorio de conectores de Claude: Claude, ChatGPT, Muse, Claude Code o Codex configuran y revisan tu WhatsApp por ti, con tu sesión y sin pasar de tu rol",
      "Se ejecuta entero sobre Cloudflare Workers + Durable Objects, o como un gateway más pequeño de un solo número en un binario de Bun o en Docker, sin base de datos ni cola externas",
      "Licencia MIT y autoalojable: tu app de Meta, tu token, tu infraestructura",
    ],
    isNot: [
      "Eccos no revende mensajes: nunca los cuenta ni les aplica margen, y Meta factura a cada empresa directamente los mensajes que cobra.",
      "Eccos no usa WhatsApp Web ni ningún cliente de ingeniería inversa, al contrario que Evolution API, WAHA u OpenWA. Llama a la Cloud API oficial de Meta.",
      "Eccos no es un constructor de chatbots ni tiene editor visual de flujos: es un gateway, y la lógica de la conversación es de tu aplicación.",
      "Eccos no es un CRM ni un helpdesk. La consola tiene una bandeja donde el equipo lee sus conversaciones y responde o reacciona a ellas, pero no hay tickets, asignaciones ni fichas de cliente: esa lógica es de tu aplicación.",
      "Eccos es un proyecto independiente y no está afiliado, respaldado ni patrocinado por Meta Platforms.",
    ],
    faq: [
      {
        q: "¿Pueden banear mi número de WhatsApp por usar Eccos?",
        a: "No. Eccos funciona sobre la Cloud API oficial de Meta, no sobre automatización de WhatsApp Web, así que no hay ninguna sesión de ingeniería inversa que los sistemas antiabuso de WhatsApp puedan detectar. Es la diferencia con los gateways no oficiales como Evolution API, WAHA u OpenWA, que manejan un cliente de ingeniería inversa y sí tienen riesgo real de restricción.",
      },
      {
        q: "¿Qué es coexistence y Eccos lo admite?",
        a: "Coexistence permite que una empresa siga respondiendo desde la app de WhatsApp Business en el teléfono mientras el mismo número envía y recibe también por la Cloud API. Eccos lo admite y reenvía a tu backend las respuestas manuales del equipo como eventos echo, así que tu sistema ve la conversación completa y no solo lo que él envió.",
      },
      {
        q: "¿Cuánto cuesta Eccos y qué le pago a Meta?",
        a: `Eccos Cloud se cobra por número conectado: ${first.monthly} € al mes el primero, +${extra.monthly} € los números 2 a 5, ${mid.monthly} € fijos de 6 a 15, ${high.monthly} € fijos de 16 a 50 y +${beyond.plusPerNumber} € por número a partir del 51, IVA no incluido. Los mensajes son ilimitados en todos los planes y Eccos no los cuenta nunca; Meta cobra a cada empresa directamente los mensajes que cobra, con el método de pago de esa empresa. Te registras y conectas tu primer número sin tarjeta, y pagas solo cuando funciona: cuando se entrega su primer mensaje o tu software recibe el primero. Desde ese momento tienes ${PRICING.setupWindowHours} horas para terminar la configuración y suscribirte. Si nunca llega a funcionar, no pagas nada. Un número que no haya empezado a funcionar ${PRICING.unstartedPauseDays} días después de conectarlo queda en pausa, con un aviso dos días antes. Un segundo número necesita la suscripción, y puedes cancelar cuando quieras, con efecto al final del periodo. El pago y las facturas los gestiona Creem, que actúa como vendedor oficial (merchant of record). Autoalojarlo es gratis bajo licencia MIT.`,
      },
      {
        q: "¿Eccos es un proveedor oficial de la API de WhatsApp Business?",
        a: "Eccos Cloud es Tech Provider verificado por Meta: Meta ha verificado la empresa y aprobado la app de Eccos en App Review, y cada número se conecta con Embedded Signup a la API oficial de WhatsApp Business (la Cloud API). Eccos no es Solution Partner (BSP) ni revende mensajes: Meta factura a cada empresa directamente.",
      },
      {
        q: "¿Cómo queda el precio de Eccos frente a Twilio, 360dialog o usar la Cloud API directamente?",
        a: `Precios de lista leídos el ${MARKET.verified}: Twilio cobra ${MARKET.twilio.perMessageUsd} $ por mensaje, entrante o saliente, además de las tarifas de Meta; 360dialog cobra ${MARKET.dialog360.perNumberEur} € por número al mes sin recargo por mensaje; Eccos Cloud cobra ${first.monthly} € al mes por el primer número y ${monthlyPrice(10)} € por diez, sin tarifa por mensaje. Usar la Cloud API de Meta directamente no tiene cuota de proveedor, pero el alta, los webhooks, los reintentos y el almacenamiento los construyes tú, que es lo que Eccos autoalojado te da gratis. La tabla completa está en https://eccos.chat/pricing.`,
      },
      {
        q: "¿Puedo autoalojar Eccos o pasar de Eccos Cloud a mi propio servidor?",
        a: "Sí, las dos cosas. Eccos tiene licencia MIT y no necesita base de datos ni cola externas. Entero lo tienes sobre Cloudflare Workers con Durable Objects; el binario de Bun, también en Docker, es un gateway más pequeño para un solo número, que envía, recibe y reenvía, sin consola. La salida de Eccos Cloud está documentada paso a paso en https://eccos.chat/migrate, incluido lo que no se puede exportar.",
      },
      {
        q: "¿Guardáis mis mensajes?",
        a: "En Eccos Cloud el historial de conversaciones se conserva para siempre por defecto, o durante una ventana de entre 30 y 3650 días que tú eliges. Los archivos multimedia se conservan con sus mensajes. El buffer de reenvío elimina el contenido de los mensajes a los 30 días por defecto; el operador lo configura entre 7 y 90 días, con el almacenamiento fijado a la jurisdicción europea de Cloudflare. Los datos no se cruzan nunca entre empresas, no se venden ni se comparten con intermediarios de datos y no se usan para publicidad ni para entrenar modelos; hay borrado por número a través de la API. Autoalojado, nada de eso llega a nosotros.",
      },
      {
        q: "¿Necesito mi propia app de Meta o ser Tech Provider?",
        a: "Autoalojándolo, traes tu propia app de Meta y tu cuenta de WhatsApp Business, y Eccos guarda esas credenciales para que tus aplicaciones solo hablen con su superficie HTTP. En Eccos Cloud no hace falta: Meta ha revisado y aprobado la app de Eccos, así que una empresa conecta su propio número con Embedded Signup sin tener que ser Tech Provider ella misma.",
      },
    ],
    offerDescription:
      "Eccos Cloud, por número conectado y mes: 5 € el primer número, mensajes ilimitados. Autoalojarlo es gratis bajo licencia MIT.",
    unitText: "número conectado",
  },
};

/** Every indexable page, with the question it answers — the shape llms.txt wants. */
export const PAGES: { url: string; title: string; answers: string }[] = [
  {
    url: "https://eccos.chat/en",
    title: "Eccos — open-source WhatsApp gateway (English)",
    answers:
      "What Eccos is, how inbound and outbound messages flow, the per-number pricing, the two ways to run it, and how data is handled.",
  },
  {
    url: "https://eccos.chat/",
    title: "Eccos — gateway de WhatsApp de código abierto (Spanish)",
    answers: "The same landing in Spanish; this is the site's default language.",
  },
  {
    url: "https://eccos.chat/en/pricing",
    title: "Eccos pricing: WhatsApp Business API per number (English; Spanish at /pricing)",
    answers:
      "What Eccos Cloud costs for any number of connected numbers, what is paid to Meta instead, what self-hosting costs, and how that compares with Twilio, 360dialog and the Cloud API used directly.",
  },
  {
    url: "https://eccos.chat/en/coexistence",
    title: "WhatsApp coexistence: the Business app and the API on one number (English; Spanish at /coexistence)",
    answers:
      "What WhatsApp coexistence is, how to connect a number that is already in the WhatsApp Business app, what your backend receives, and Meta's requirements and limits.",
  },
  {
    url: "https://eccos.chat/en/coexistence-providers",
    title: "WhatsApp coexistence providers compared (English; Spanish at /coexistence-providers)",
    answers:
      "List prices for one and five numbers at nine providers that offer the WhatsApp API, and at Meta directly, which ones keep the WhatsApp Business app working, which one fits each case and what to ask before connecting.",
  },
  {
    url: "https://eccos.chat/en/faq",
    title: "Eccos FAQ (English; Spanish at /faq)",
    answers:
      "Pre-sales questions: what the price includes, Meta's template fees and verification limits, paying only once your number works, coexistence, sending from your own scripts, webhooks, rate limits, workspaces, GDPR and moving to self-hosted.",
  },
  {
    url: "https://eccos.chat/it",
    title: "Eccos — open-source WhatsApp gateway (Italian)",
    answers: "The same landing in Italian.",
  },
  {
    url: "https://eccos.chat/it/pricing",
    title: "Eccos pricing (Italian; English at /en/pricing)",
    answers: "The same pricing page in Italian: the per-number tariff, what is paid to Meta, and the comparison with Twilio, 360dialog and the Cloud API.",
  },
  {
    url: "https://eccos.chat/it/coexistence",
    title: "WhatsApp coexistence (Italian; English at /en/coexistence)",
    answers: "The same coexistence guide in Italian.",
  },
  {
    url: "https://eccos.chat/it/coexistence-providers",
    title: "WhatsApp coexistence providers compared (Italian; English at /en/coexistence-providers)",
    answers:
      "The same comparison in Italian.",
  },
  {
    url: "https://eccos.chat/it/faq",
    title: "Eccos FAQ (Italian; English at /en/faq)",
    answers: "The same pre-sales FAQ in Italian.",
  },
  {
    url: "https://eccos.chat/pt",
    title: "Eccos — open-source WhatsApp gateway (Portuguese)",
    answers: "The same landing in Portuguese.",
  },
  {
    url: "https://eccos.chat/pt/pricing",
    title: "Eccos pricing (Portuguese; English at /en/pricing)",
    answers: "The same pricing page in Portuguese: the per-number tariff, what is paid to Meta, and the comparison with Twilio, 360dialog and the Cloud API.",
  },
  {
    url: "https://eccos.chat/pt/coexistence",
    title: "WhatsApp coexistence (Portuguese; English at /en/coexistence)",
    answers: "The same coexistence guide in Portuguese.",
  },
  {
    url: "https://eccos.chat/pt/coexistence-providers",
    title: "WhatsApp coexistence providers compared (Portuguese; English at /en/coexistence-providers)",
    answers:
      "The same comparison in Portuguese.",
  },
  {
    url: "https://eccos.chat/pt/faq",
    title: "Eccos FAQ (Portuguese; English at /en/faq)",
    answers: "The same pre-sales FAQ in Portuguese.",
  },
  {
    url: "https://docs.eccos.chat",
    title: "Eccos Cloud API documentation",
    answers:
      "Authentication, sending messages and templates, idempotency, errors and rate limits, bulk and scheduled sends, webhooks and the event reference.",
  },
  {
    url: "https://docs.eccos.chat/supabase",
    title: "WhatsApp in your own CRM with Supabase",
    answers:
      "Tables, a signed webhook, a function to reply and a check that keeps an assistant quiet when a person answers, for a CRM you build on Supabase while the number stays on the phone.",
  },
  {
    url: "https://docs.eccos.chat/mcp",
    title: "Eccos for AI agents (MCP)",
    answers:
      "Connecting Claude, ChatGPT, Muse, Claude Code or Codex to Eccos over MCP: the scopes you grant, approving sensitive actions, what reaches the model provider, and the tool catalog.",
  },
  {
    url: "https://eccos.chat/migrate",
    title: "Migration guide: Eccos Cloud to self-host",
    answers:
      "How to leave Eccos Cloud for your own infrastructure: what moves, what cannot be exported, and the order of the cutover.",
  },
  {
    url: "https://eccos.chat/privacy",
    title: "Privacy policy",
    answers:
      "What personal data Eccos processes as controller, who else receives data and where, and data-subject rights. The retention periods and subprocessors for conversation data are in the annex to the terms.",
  },
  {
    url: "https://eccos.chat/terms",
    title: "Terms of service",
    answers: `The terms Eccos Cloud is offered under: pricing, when payment starts, payment through Creem, cancellation and the data processing agreement, with its retention periods and subprocessors.`,
  },
  {
    url: "https://eccos.chat/data-deletion",
    title: "Data deletion",
    answers: "How a business or an end user requests deletion of their data, and what gets deleted.",
  },
  {
    url: "https://eccos.chat/legal",
    title: "Legal notice",
    answers: "Who owns Eccos and eccos.chat, with the identification and contact details Spanish law requires.",
  },
  {
    url: "https://github.com/santigamo/eccos",
    title: "Source repository (GitHub, MIT)",
    answers:
      "The code, the HTTP API reference, the quickstarts for Bun, Docker and Cloudflare Workers, and the architecture documents.",
  },
];
