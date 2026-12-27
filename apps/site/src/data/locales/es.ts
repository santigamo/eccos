import { MARKET, PRICING, SITE, first, extra, mid, high, beyond, monthlyPrice } from "../facts";
import type { LocaleContent } from "../types";

const eur = (n: number) => `${n} €`;
const verified = new Date(MARKET.verified).toLocaleDateString("es-ES", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const metaDoc =
  "https://developers.facebook.com/docs/whatsapp/embedded-signup/custom-flows/onboarding-business-app-users";
const usd = (n: number) => `${String(n).replace(".", ",")} $`;
const price = PRICING.firstNumber;

export const es: LocaleContent = {
  ui: {
    ogLocale: "es_ES",
    langName: "Español",
    skip: "Saltar al contenido",
    primaryNav: "Navegación principal",
    howItWorks: "Cómo funciona",
    pricing: "Precios",
    runIt: "Cómo usarlo",
    yourData: "Tus datos",
    coexistence: "Coexistencia",
    faq: "Preguntas",
    faqLong: "Preguntas frecuentes",
    logIn: "Entrar",
    menu: "Menú",
    langLabel: "Idioma",
    theme: { label: "Tema", auto: "automático", light: "claro", dark: "oscuro" },
    ogDescription:
      "Uno o cincuenta números, tuyos o de tus clientes. Precio por número, sin cargos de Eccos por mensaje. Autoalójalo o deja que lo operemos por ti.",
    ogImageAlt: "Eccos, gateway open source para WhatsApp",
    disclaimer:
      "Eccos es un proyecto independiente y no está afiliado, respaldado ni patrocinado por Meta Platforms. WhatsApp es una marca de Meta.",
    product: "Producto",
    privacy: "Privacidad",
    terms: "Términos",
    dataDeletion: "Eliminación de datos",
    legalNotice: "Aviso legal",
    migration: "Migración",
    connect: "Contacto",
    faqBand: {
      label: "Preguntas frecuentes",
      headingPlain: "Lo que se pregunta ",
      headingPx: "antes de conectar",
      moreBefore: "Hay más respuestas, sobre la API, Meta y el RGPD, en las ",
      moreLink: "preguntas frecuentes",
    },
  },
  landing: {
    title: "Eccos · gateway de código abierto para la API de WhatsApp Business",
    description:
      "Gateway de WhatsApp de código abierto sobre la API oficial de WhatsApp Business (Cloud API de Meta). Precio fijo por número conectado desde 5 € al mes, sin tarifa ni recargo por mensaje, con coexistencia con la app de WhatsApp Business. Autoalójalo gratis o deja que lo gestionemos por ti.",
  },
  faqPageText: {
    title: "Preguntas frecuentes sobre Eccos: precio, Meta, API y RGPD",
    description:
      "Respuestas a lo que se pregunta antes de contratar Eccos: qué incluye el precio, qué cobra Meta, cuándo empiezas a pagar, la coexistencia con la app de WhatsApp Business, la API, los webhooks y el RGPD.",
    h1: "Preguntas frecuentes",
    ledeBefore: "Lo que nos preguntan antes de conectar un número, agrupado por tema. Si tu duda no está aquí, escríbenos a ",
    topics: "Temas",
  },
  pricingPage: {
    title: "Precios de Eccos: API de WhatsApp Business desde 5 € por número, sin coste por mensaje",
    description: `Eccos Cloud cuesta ${first.monthly} € al mes por el primer número de WhatsApp, ${monthlyPrice(5)} € por cinco y ${monthlyPrice(10)} € por diez, con mensajes ilimitados y sin recargo sobre las tarifas de Meta. Autoalojarlo es gratis. Comparativa con Twilio, 360dialog y la Cloud API directa.`,
    h1: "Precios de Eccos: la API de WhatsApp Business por número, sin coste por mensaje",
    lede: `Eccos Cloud cuesta <strong>${eur(first.monthly)} al mes por el primer número de WhatsApp</strong>, ${eur(monthlyPrice(5))} por cinco y ${eur(monthlyPrice(10))} por diez. Los mensajes son ilimitados en todos los planes: Eccos no cobra tarifa por mensaje ni aplica recargo sobre las tarifas de Meta, y Meta factura a cada empresa directamente sus propias conversaciones. Autoalojar el mismo código, con licencia ${SITE.license}, es gratis.`,
    tariff: {
      h2: "La tarifa de Eccos Cloud",
      table: {
        label: "Tarifa de Eccos Cloud",
        head: ["Números conectados", "Al mes, sin IVA"],
        rows: [
          ["El primer número", eur(first.monthly)],
          ["Números 2 a 5", `+${eur(extra.monthly)} por número`],
          ["De 6 a 15 números", `${eur(mid.monthly)} fijos`],
          ["De 16 a 50 números", `${eur(high.monthly)} fijos`],
          ["Más de 50", `${eur(high.monthly)} + ${eur(beyond.plusPerNumber)} por número a partir del 51`],
          ["Mensajes", "Ilimitados, en todos los planes"],
        ],
      },
      note: "La única métrica es el número conectado. Entrantes, salientes, plantillas, multimedia y las respuestas que el equipo escribe desde el teléfono no se cuentan.",
    },
    examples: {
      h2: "Cuánto pagas según tus números",
      table: {
        label: "Ejemplos de precio",
        head: ["Números de WhatsApp", "Eccos Cloud al mes"],
        rows: [1, 3, 5, 10, 30, 60].map((n) => [String(n), eur(monthlyPrice(n))]),
      },
    },
    meta: {
      h2: "Qué le pagas a Meta",
      html: "Las tarifas de WhatsApp las cobra Meta, no Eccos. Cada empresa conecta su propia cuenta de WhatsApp Business con su método de pago, y Meta le factura sus mensajes de plantilla según el país y la categoría (marketing, utilidad, autenticación). Las respuestas dentro de la ventana de atención de 24 horas son gratis hasta 1.000 por número al mes; a partir de ahí Meta las cobra. Eccos es Tech Provider, y Meta no permite a los Tech Provider facturar el uso de mensajes: por eso aquí no hay contador, ni recargo, ni saldo que recargar.",
    },
    compare: {
      h2: "Comparado con otras formas de usar la API de WhatsApp Business",
      table: {
        label: "Comparativa de precios",
        head: ["Opción", "Cuota del proveedor", "Diez números, 20.000 mensajes al mes"],
        rows: [
          ["Eccos Cloud", `${eur(first.monthly)} el primer número, por tramos después; sin tarifa por mensaje`, eur(monthlyPrice(10))],
          ["Eccos autoalojado", "Gratis (MIT); pagas tu infraestructura", "0 € a Eccos"],
          ["Cloud API de Meta, directa", "Sin cuota; construyes y operas la integración", "0 € de cuota"],
          ["360dialog", `${MARKET.dialog360.perNumberEur} € por número al mes, sin recargo por mensaje`, eur(MARKET.dialog360.perNumberEur * 10)],
          ["Twilio", `${MARKET.twilio.perMessageUsd} $ por mensaje, entrante o saliente, sin cuota fija`, `${MARKET.twilio.perMessageUsd * 20000} $`],
        ],
      },
      html: `Precios de lista leídos en la página de precios de cada proveedor (<a href="${MARKET.dialog360.source}" rel="noreferrer">360dialog</a>, <a href="${MARKET.twilio.source}" rel="noreferrer">Twilio</a>) el ${verified}; en todos los casos las tarifas de Meta van aparte. El precio no es lo único: 360dialog y Twilio son empresas con soporte y acuerdos de nivel de servicio, y Eccos es un proyecto de código abierto operado por una sola persona. Lo que Eccos ofrece a cambio es precio por número, <a href="/coexistence">coexistencia con la app de WhatsApp Business</a>, almacenamiento en la jurisdicción europea de Cloudflare y una <a href="/migrate">salida documentada a tu propio servidor</a>.`,
    },
    selfHost: {
      h2: "Cuánto cuesta autoalojarlo",
      html: `Nada a Eccos: el código es el mismo y la licencia es ${SITE.license}. En Cloudflare pagas el plan de Workers de 5 $ al mes que exigen los Durable Objects, y hasta unos quinientos mil eventos al mes esa cuota es toda la factura. El binario de Bun, o Docker, en cualquier servidor te da un gateway más pequeño para un solo número: envía, recibe y reenvía, sin consola. Autoalojándolo traes tu propia app de Meta; en Eccos Cloud usas la nuestra, ya aprobada. El código y las guías están en <a href="${SITE.repo}" rel="noreferrer">GitHub</a>.`,
    },
    pay: {
      h2: "Cuándo pagas y cómo cancelar",
      html: `Conecta tu número primero y paga solo cuando funcione. Te registras y conectas tu primer número sin tarjeta. Funciona cuando se entrega su primer mensaje o tu software recibe el primero desde Eccos, y desde ese momento tienes ${PRICING.setupWindowHours} horas para terminar la configuración y suscribirte; si no, el número queda en pausa hasta que te suscribas. Si nunca llega a funcionar, no pagas nada. Un número que no haya empezado a funcionar ${PRICING.unstartedPauseDays} días después de conectarlo queda en pausa, con un aviso dos días antes. Un segundo número necesita la suscripción. Puedes cancelar cuando quieras, con efecto al final del periodo pagado. El pago y las facturas los gestiona Creem como vendedor oficial (merchant of record). Las condiciones completas están en los <a href="/terms/es">términos</a>.`,
      cta: "Crear tu cuenta",
    },
  },
  coexistencePage: {
    title: "Coexistencia de WhatsApp: la app Business y la API en el mismo número — Eccos",
    description: `Qué es la coexistencia de WhatsApp, cómo conectar a la API oficial un número que ya usas en la app de WhatsApp Business sin perderlo del teléfono, qué recibe tu backend y qué límites pone Meta. Con Eccos, desde ${price} € al mes por número.`,
    h1: "Coexistencia de WhatsApp: la app Business y la API en el mismo número",
    lede: `La coexistencia de WhatsApp (<em>coexistence</em>) es la forma oficial de Meta de conectar a la API de WhatsApp Business (la Cloud API) un número que ya se usa en la app de WhatsApp Business, <strong>sin sacarlo del teléfono</strong>. El equipo sigue respondiendo a mano desde la app, tu software envía y recibe por la API en ese mismo número, y Eccos reenvía a tu backend los dos lados de la conversación. Eccos admite coexistencia en todos los planes, desde ${price} € al mes por número, y también autoalojado en Cloudflare Workers.`,
    sections: [
      {
        h2: "Cómo conectar un número con coexistencia en Eccos",
        items: [
          `Crea tu cuenta en <a href="${SITE.signup}">app.eccos.chat</a> y abre <strong>Números</strong>.`,
          "Conecta el número con el Embedded Signup de Meta y elige <strong>«En WhatsApp Business»</strong>. La otra opción, para números nuevos, saca de la app un número que hoy esté en WhatsApp.",
          "Eccos pide a Meta la sincronización de contactos y del historial de chats dentro de las 24 horas que Meta da para hacerlo, y los guarda con el resto de tus conversaciones.",
          "En <strong>Webhooks</strong>, indica la URL de tu backend. Desde ese momento recibe todos los eventos del número, firmados con HMAC y con reintentos.",
        ],
        paras: [
          "No hace falta que la empresa cree una app en Meta ni que sea Tech Provider: usa la app de Eccos, que Meta ya ha revisado y aprobado. Autoalojando Eccos, la app de Meta y esa aprobación son las tuyas.",
        ],
      },
      {
        h2: "Qué recibe tu backend",
        items: [
          "<strong>Los mensajes de los clientes</strong>, como en cualquier número de la API.",
          "<strong>Lo que el equipo escribe desde el teléfono</strong>: el texto llega como evento <code>echo</code> y lo demás (fotos, audios, documentos, botones pulsados, ediciones y mensajes borrados) como <code>message_echo</code>.",
          "<strong>Los estados de entrega y lectura</strong>, también de los mensajes enviados desde la app.",
        ],
        paras: [
          'Así tu sistema ve la conversación entera y no solo lo que él envió: puede dejar de mandar un recordatorio si recepción ya contestó a mano. El formato de cada evento está en la <a href="https://docs.eccos.chat/event-reference">referencia de eventos</a>.',
        ],
      },
      {
        h2: "Requisitos y límites que pone Meta",
        items: [
          "Tiene que ser la app de <strong>WhatsApp Business</strong>, versión 2.24.17 o superior. El WhatsApp personal no sirve.",
          "Un número en coexistencia tiene un caudal fijo de <strong>20 mensajes por segundo</strong> por la API.",
          "Se sincroniza el historial de los chats individuales de los últimos <strong>180 días</strong>; los archivos multimedia, solo los de los últimos 14 días. Los grupos no se sincronizan.",
          "En la app se desactivan los mensajes temporales, los de ver una vez y la ubicación en tiempo real, y las listas de difusión pasan a ser de solo lectura.",
          "Hay que abrir la app en el teléfono principal de vez en cuando: Meta desconecta el número tras unos 14 días sin actividad.",
          "Los mensajes enviados desde la app siguen siendo gratis; los enviados por la API se pagan a Meta con sus tarifas de la Cloud API.",
        ],
        paras: [
          `Son condiciones de Meta, iguales con cualquier proveedor, tomadas de su <a href="${metaDoc}" rel="noreferrer">documentación de coexistencia</a> el 16 de noviembre de 2026.`,
        ],
      },
      {
        h2: "Cuánto cuesta",
        paras: [
          `En Eccos Cloud, ${price} € al mes por el primer número y menos por cada uno adicional, con mensajes ilimitados: las respuestas que el equipo escribe desde el teléfono no se cuentan ni se cobran. La tarifa completa está en <a href="/pricing">precios</a>. Cómo queda frente a los demás proveedores está en la <a href="/coexistence-providers">comparativa</a>.`,
        ],
        cta: "Crear tu cuenta",
      },
    ],
  },
  providersPage: {
    title: "Proveedores de coexistencia de WhatsApp: comparativa de precios y límites",
    description: `Nueve proveedores, y Meta directamente, para usar la API de WhatsApp en un número que sigues teniendo en el móvil. Precios de lista leídos en la página de cada uno el ${verified}, para qué sirve cada uno y qué comprobar antes.`,
    h1: "Proveedores de coexistencia de WhatsApp, comparados",
    lede: `Para conectar WhatsApp a tu propio CRM o aplicación <strong>y seguir contestando desde la app de WhatsApp Business</strong> necesitas un proveedor que admita <a href="/coexistence">coexistencia</a>. De uno a cinco números, el más barato que hemos encontrado es kirim.dev. Eccos cuesta ${eur(first.monthly)} por el primer número, es de código abierto y te lo puedes llevar a tu servidor. Eccos lo hacemos nosotros, así que compruébanos también: las fuentes están enlazadas bajo la tabla.`,
    table: {
      label: "Comparativa de proveedores de coexistencia de WhatsApp",
      head: ["Proveedor", "Un número, al mes", "Cinco números, al mes", "Tarifa del proveedor por mensaje", "Conviene saber"],
      rows: [
        ["Eccos Cloud", eur(first.monthly), eur(monthlyPrice(5)), "Ninguna", "Código abierto, con una guía para pasarlo a tu servidor. Lo lleva una sola persona"],
        ["kirim.dev", usd(MARKET.kirim.oneUsd), usd(MARKET.kirim.fiveUsd), "Ninguna", "El precio más bajo de esta tabla de uno a cinco números"],
        ["easyCoexistence", usd(MARKET.easyCoexistence.perNumberUsd), usd(MARKET.easyCoexistence.perNumberUsd * 5), "Ninguna", "Conecta también otros canales"],
        ["Dualhook", usd(MARKET.dualhook.oneUsd), usd(MARKET.dualhook.fiveUsd), "Ninguna", "Meta envía los mensajes directamente a tu servidor. No guarda ninguno"],
        ["WAIA Connect", usd(MARKET.waia.oneUsd), usd(MARKET.waia.fiveUsd), "Ninguna", "14 días de prueba sin tarjeta"],
        ["Kapso", "0 $, hasta 2.000 mensajes", usd(MARKET.kapso.fiveUsd), "Ninguna dentro de los mensajes del plan", "Incluye bandeja de equipo y agentes de IA"],
        ["360dialog", eur(MARKET.dialog360.perNumberEur), eur(MARKET.dialog360.perNumberEur * 5), "Ninguna", "Soporte 24/7 con compromiso de primera respuesta"],
        ["Telnyx", "Sin cuota fija", "Sin cuota fija", usd(MARKET.telnyx.perMessageUsd), "Pagas por uso"],
        ["Twilio", "Sin cuota fija", "Sin cuota fija", usd(MARKET.twilio.perMessageUsd), "Su guía de alta pide borrar antes la cuenta de WhatsApp: no encaja si quieres conservar la app"],
        ["Meta directamente", "Sin cuota fija", "Sin cuota fija", "Ninguna", "Tienes que ser tú Solution Partner o Tech Provider"],
      ],
    },
    note: `Precios sin impuestos, en la moneda que publica cada proveedor, leídos el ${verified}: <a href="${MARKET.kirim.source}" rel="noreferrer">kirim.dev</a>, <a href="${MARKET.easyCoexistence.source}" rel="noreferrer">easyCoexistence</a>, <a href="${MARKET.dualhook.source}" rel="noreferrer">Dualhook</a>, <a href="${MARKET.waia.source}" rel="noreferrer">WAIA Connect</a>, <a href="${MARKET.kapso.source}" rel="noreferrer">Kapso</a>, <a href="${MARKET.dialog360.source}" rel="noreferrer">360dialog</a>, <a href="${MARKET.telnyx.source}" rel="noreferrer">Telnyx</a>, <a href="${MARKET.twilio.source}" rel="noreferrer">Twilio</a> y su <a href="${MARKET.twilioSignUp}" rel="noreferrer">guía de alta</a>. Lo que cobra Meta por los mensajes va aparte con todos.`,
    sections: [
      {
        h2: "Cuál te encaja",
        items: [
          "<strong>El precio más bajo para pocos números</strong>: kirim.dev.",
          `<strong>Código abierto, datos guardados en la UE y salida a tu propio servidor</strong>: Eccos. De seis a quince números cuesta ${eur(mid.monthly)} en total.`,
          "<strong>Que el proveedor no guarde copia de tus mensajes</strong>: Dualhook, o Eccos con el modo <a href=\"https://docs.eccos.chat/relay-only\">solo reenvío</a> activado.",
          "<strong>Una empresa con equipo de soporte detrás</strong>: 360dialog.",
          "<strong>Bandeja y agentes de IA listos para usar</strong>: Kapso.",
        ],
        paras: [],
      },
      {
        h2: "Qué preguntar a cualquier proveedor antes de conectar",
        items: [
          "¿Llega a tu webhook lo que tu equipo escribe desde el móvil? Sin eso, tu CRM solo ve media conversación.",
          "¿Importa el historial de chats? Meta solo lo permite en las primeras 24 horas tras conectar.",
          "¿Qué guarda, dónde y durante cuánto tiempo?",
          "¿Cómo te vas, y qué pierdes al irte?",
          "¿Quién responde cuando algo falla, y en cuánto tiempo?",
        ],
        paras: [
          "Los límites que pone Meta son los mismos con todos. Están en la <a href=\"/coexistence\">página de coexistencia</a>.",
        ],
      },
      {
        h2: "Pruébalo con tu número",
        paras: [
          "Conectas tu primer número a Eccos sin tarjeta y pagas solo cuando funcione. Si tu CRM está en Supabase, hay una <a href=\"https://docs.eccos.chat/supabase\">guía paso a paso</a> con el código, en inglés.",
        ],
        cta: "Crear tu cuenta",
      },
    ],
  },
};
