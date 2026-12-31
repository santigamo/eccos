import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";
import type { MailCopy } from "./en";

/** Spanish is Spain's, with tú. The funnel emails are Santi's own notes: short, cordial, concrete. */
export const es: MailCopy = {
  founder: "Fundador de Eccos",
  fallbackName: "equipo",
  moment: (day, time) => `${day} a las ${time}`,
  yourNumber: "tu número",

  twoFactorChange: {
    enabled: "Se ha activado la verificación en dos pasos.",
    disabled: "Se ha desactivado la verificación en dos pasos.",
    "backup-codes": "Se han generado códigos de respaldo nuevos, y los anteriores ya no funcionan.",
  },

  funnel: {
    firstMessage: {
      webhook: (time) => `Tu primer mensaje ha llegado hoy a tu herramienta a través de Eccos, a las ${time}.`,
      outbound: (time) => `Tu primer mensaje ha pasado hoy por Eccos, a las ${time}.`,
    },
    pausedOpening: {
      windowEnded: (time, phone) => `Tu periodo de configuración terminó hoy a las ${time}, así que ${phone} está en pausa.`,
      neverActivated: (phone) => `No ha pasado ningún mensaje por ${phone} en los 14 días desde que lo conectaste, así que está en pausa.`,
    },
    recovery: {
      saw: "He visto que tu número no ha llegado a conectarse.",
      causes: {
        "3441067": "Parece que otro proveedor de WhatsApp todavía lo tiene. Normalmente, cuando lo libera, se conecta al siguiente intento.",
        "3441069": "Parece que el número sigue en uso en la app normal de WhatsApp. Normalmente, cuando queda libre ahí, se conecta al siguiente intento.",
        "3441075": "Parece que Meta ha pedido el PIN de 6 dígitos que protege el número. Normalmente, con el PIN a mano, se conecta al siguiente intento.",
        "1690114": "Parece que Meta no quiso crear otro portfolio comercial para tu cuenta de Facebook. Normalmente, eligiendo el que ya tienes, se conecta al siguiente intento.",
      },
    },
    alert: {
      situation: {
        send_blocked: (phone, code) => `Meta está rechazando los mensajes que envía ${phone}${code ? ` (error #${code})` : ""}, así que no sale nada de lo que envías por Eccos.`,
        access_denied: (phone) =>
          `Meta responde a los mensajes que envía ${phone} con "Access denied" (#131005), y no parece la restricción de 24 horas de la app WhatsApp Business.`,
        webhook_failing: (phone) => `La dirección de tu herramienta sigue rechazando los mensajes que Eccos le reenvía de ${phone}. Están guardados.`,
        waba_disconnected: (phone, code) =>
          code === "coexistence_lapsed"
            ? `${phone} ha salido de la API de WhatsApp Cloud, probablemente porque la app WhatsApp Business lleva días sin abrirse. Abre la app WhatsApp Business o vuelve a conectar el número en Eccos para seguir.`
            : `${phone} ya no está conectado a Eccos, así que no entran ni salen mensajes.`,
        connect_failed: (_phone, code) => `Meta paró tus dos últimos intentos de conectar un número${code ? ` (error #${code})` : ""}.`,
      },
      action: {
        send_blocked: "Los pasos para arreglarlo en Meta están en tu número, en Eccos.",
        access_denied: "Suele ser que el método de pago de la cuenta sigue ligado a un proveedor anterior. Los mensajes fallidos están en Eccos.",
        webhook_failing: "Cuando vuelva a responder, puedes reenviarlos desde Eccos.",
        waba_disconnected: "Volver a conectarlo lleva un par de minutos.",
        connect_failed: "Vuelve a intentarlo desde Números en Eccos: si Meta vuelve a mostrar el error, Eccos te dice cómo arreglarlo.",
      },
      owner: (name, id) => `Arregla la facturación en el portfolio ${name ? `${name} (ID ${id})` : `con ID ${id}`}, el propietario de esta cuenta de WhatsApp.`,
    },
  },

  account: {
    greeting: "Hola {{name}},",
    pasteLink: "Si el botón no funciona, pega esto en tu navegador:",
    invitedBy: "Invitación de",
    tagline: "Eccos &middot; la API oficial de WhatsApp Cloud, en infraestructura que es tuya.",
  },

  accountTemplates: {
    "verify-email": {
      subject: "Verifica tu email de Eccos",
      title: "Verifica tu email de Eccos",
      preheader: `Confirma esta dirección para terminar de configurar tu cuenta de Eccos. El enlace es válido durante ${AUTH_LINK_EXPIRY.es}.`,
      heading: "Verifica tu email",
      intro: `Confirma esta dirección para terminar de configurar tu cuenta de Eccos. El enlace de abajo es válido durante ${AUTH_LINK_EXPIRY.es}.`,
      button: "Verificar mi email",
      notice: "Si no te has registrado en Eccos, ignora este email. La cuenta no se puede usar sin esta confirmación.",
      text: `ECCOS

Hola {{name}},

Confirma esta dirección para terminar de configurar tu cuenta de Eccos.
El enlace de abajo es válido durante ${AUTH_LINK_EXPIRY.es}.

{{url}}

Si no te has registrado en Eccos, ignora este email. La cuenta no se
puede usar sin esta confirmación.

Eccos: la API oficial de WhatsApp Cloud, en infraestructura que es tuya.
`,
    },
    "reset-password": {
      subject: "Restablece tu contraseña de Eccos",
      title: "Restablece tu contraseña de Eccos",
      preheader: `Elige una contraseña nueva para tu cuenta de Eccos. El enlace es válido durante ${AUTH_LINK_EXPIRY.es}.`,
      heading: "Restablece tu contraseña",
      intro: `Alguien ha pedido restablecer la contraseña de tu cuenta de Eccos. Si has sido tú, elige una nueva con el enlace de abajo; es válido durante ${AUTH_LINK_EXPIRY.es}.`,
      button: "Elegir una contraseña nueva",
      notice: "Si no lo has pedido tú, ignora este email. Tu contraseña no cambia.",
      text: `ECCOS

Hola {{name}},

Alguien ha pedido restablecer la contraseña de tu cuenta de Eccos. Si
has sido tú, elige una nueva con el enlace de abajo; es válido durante
${AUTH_LINK_EXPIRY.es}.

{{url}}

Si no lo has pedido tú, ignora este email. Tu contraseña no cambia.

Eccos: la API oficial de WhatsApp Cloud, en infraestructura que es tuya.
`,
    },
    "invite-member": {
      subject: "{{inviter_name}} te ha invitado a {{workspace}} en Eccos",
      title: "Te han invitado a un espacio de trabajo en Eccos",
      preheader: "{{inviter_name}} te ha invitado al espacio de trabajo {{workspace}} en Eccos.",
      heading: "{{inviter_name}} te ha invitado a {{workspace}}",
      intro: "Eccos es la consola de operador de la API oficial de WhatsApp Cloud. Al aceptar la invitación tendrás acceso al espacio de trabajo {{workspace}}.",
      button: "Aceptar la invitación",
      extra: "Necesitarás una cuenta de Eccos con esta dirección de email para aceptar. Puedes crearla desde la misma página.",
      notice: "Si no conoces a {{inviter_name}}, ignora este email. No pasa nada hasta que se acepte la invitación.",
      text: `ECCOS

{{inviter_name}} te ha invitado a {{workspace}}

Eccos es la consola de operador de la API oficial de WhatsApp Cloud.
Al aceptar la invitación tendrás acceso al espacio de trabajo {{workspace}}.

INVITACIÓN DE
{{inviter_name}}
{{inviter_email}}

Aceptar la invitación:
{{accept_url}}

Necesitarás una cuenta de Eccos con esta dirección de email para
aceptar. Puedes crearla desde la misma página.

Si no conoces a {{inviter_name}}, ignora este email. No pasa nada hasta
que se acepte la invitación.

Eccos: la API oficial de WhatsApp Cloud, en infraestructura que es tuya.
`,
    },
    "two-factor-code": {
      subject: "Tu código para configurar la verificación en dos pasos",
      title: "Tu código para configurar la verificación en dos pasos",
      preheader: "Tu código para configurar la verificación en dos pasos. Válido durante 10 minutos.",
      heading: "Configura la verificación en dos pasos",
      intro: "Usa este código para configurar la verificación en dos pasos en tu cuenta de Eccos. Es válido durante 10 minutos y funciona una sola vez.",
      notice: "Si no lo has pedido tú, puede que alguien conozca tu contraseña. Cámbiala y escribe a santi@eccos.chat.",
      text: `ECCOS

Hola {{name}},

Usa este código para configurar la verificación en dos pasos en tu cuenta de Eccos:

{{code}}

Es válido durante 10 minutos y funciona una sola vez.

Si no lo has pedido tú, puede que alguien conozca tu contraseña.
Cámbiala y escribe a santi@eccos.chat.

Eccos: la API oficial de WhatsApp Cloud, en infraestructura que es tuya.
`,
    },
    "two-factor-changed": {
      subject: "Ha cambiado la verificación en dos pasos de tu cuenta de Eccos",
      title: "Ha cambiado la verificación en dos pasos de tu cuenta de Eccos",
      preheader: "Un cambio en la verificación en dos pasos de tu cuenta de Eccos.",
      heading: "Ha cambiado la verificación en dos pasos",
      intro: "{{change}}",
      notice: "Si has sido tú, no tienes que hacer nada. Si no, restablece tu contraseña y escribe a santi@eccos.chat.",
      text: `ECCOS

Hola {{name}},

{{change}}

Si has sido tú, no tienes que hacer nada. Si no, restablece tu
contraseña y escribe a santi@eccos.chat.

Eccos: la API oficial de WhatsApp Cloud, en infraestructura que es tuya.
`,
    },
  },

  templates: {
    "funnel-recovery": {
      subject: "¿Algún problema al conectar tu número?",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "Soy Santi, el que ha hecho Eccos. Gracias por probarlo 😄" },
        {
          p: "{{situation}} Puedes [retomarlo donde lo dejaste]({{url}}) cuando quieras.",
          text: "{{situation}} Puedes retomarlo donde lo dejaste cuando quieras: {{url}}",
        },
        {
          p: "¿Te has atascado? Responde a este email y te ayudo yo mismo. Y si Eccos no era lo que buscabas, a mí también me sirve saberlo.",
        },
      ],
    },
    "funnel-not-connected": {
      subject: "¿Te ayudo a conectar tu número?",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "Soy Santi, el que ha hecho Eccos. Gracias por darle una oportunidad 😄" },
        {
          p: "He visto que todavía no has conectado tu número de WhatsApp. Se hace desde el navegador, mejor en un ordenador: [entra en Números]({{url}}) y sigue los pasos. El primer número lo conectas sin tarjeta y solo pagas cuando funcione.",
          text: "He visto que todavía no has conectado tu número de WhatsApp. Se hace desde el navegador, mejor en un ordenador: entra en Números ({{url}}) y sigue los pasos. El primer número lo conectas sin tarjeta y solo pagas cuando funcione.",
        },
        { p: "Si no era lo que buscabas también me ayuda saberlo, ¿qué podría hacer para que te resultase más fácil usarlo?" },
      ],
    },
    "funnel-activated": {
      subject: "Tu número de WhatsApp ya funciona",
      preheader: "Tu número está configurado y funcionando.",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "{{first_message}} Tu número **{{phone}}** está configurado y funcionando." },
        { p: "Tienes 72 horas para seguir configurando, hasta el **{{window_ends}}**." },
        {
          p: "Para mantenerlo funcionando después, la suscripción cuesta 5 € al mes por este número, más IVA. Eccos nunca cobra por mensaje.",
        },
        { button: "Empezar la suscripción" },
        {
          p: "Si no te suscribes, no se borra nada. Se detiene el envío y los mensajes nuevos no se reenvían a tu herramienta hasta que te suscribas.",
        },
        { p: "Cualquier duda, responde a este email." },
      ],
    },
    "funnel-window-ending": {
      subject: "Te quedan 24 horas para mantener tu número en marcha",
      preheader: "Tu periodo de configuración termina mañana.",
      blocks: [
        { p: "Hola {{name}}," },
        {
          p: "Tu periodo de configuración termina mañana, **{{window_ends}}**. A partir de entonces, Eccos deja de enviar y deja de reenviar los mensajes nuevos a tu herramienta.",
        },
        { p: "Los mensajes nuevos se siguen guardando, puedes seguir leyéndolos en Eccos y tu número sigue registrado en Meta." },
        { p: "Para mantenerlo todo en marcha, la suscripción cuesta 5 € al mes, más IVA." },
        { button: "Empezar la suscripción" },
        { p: "Si algo te frena, respóndeme y cuéntamelo." },
      ],
    },
    "funnel-paused": {
      subject: "Tu número está en pausa. No se ha perdido nada.",
      preheader: "Los mensajes se siguen guardando. Suscríbete para reanudar.",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "{{opening}}" },
        { list: "Qué se ha detenido", items: ["El envío de mensajes a través de Eccos.", "El reenvío de los mensajes nuevos a tu herramienta."] },
        {
          list: "Qué sigue funcionando",
          items: ["Cada mensaje nuevo se guarda.", "Puedes leerlo todo en Eccos.", "Tu número sigue registrado en Meta."],
        },
        { p: "Cuando te suscribas (5 € al mes, más IVA), todo vuelve a funcionar." },
        { button: "Empezar la suscripción" },
        { p: "Después, tú decides si quieres enviar los mensajes guardados a tu herramienta. Eccos nunca los envía por su cuenta." },
        { p: "Cualquier duda, responde a este email." },
      ],
    },
    "funnel-activation-nudge": {
      subject: "Tu número ya está conectado. ¿Lo vemos funcionar?",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "Tu número {{phone}} ya está conectado a Eccos, pero todavía no ha pasado ningún mensaje por él." },
        {
          p: "La prueba más rápida lleva un minuto: [escribe un WhatsApp a tu número y contéstalo desde Eccos]({{url}}). Cuando te llegue la respuesta, ya funciona.",
          text: "La prueba más rápida lleva un minuto: escribe un WhatsApp a tu número y contéstalo desde Eccos. Cuando te llegue la respuesta, ya funciona: {{url}}",
        },
        { p: "¿Te has atascado? Responde a este email y te ayudo yo mismo." },
      ],
    },
    "funnel-alert": {
      subject: "Tu número de WhatsApp necesita un vistazo",
      preheader: "Una nota breve sobre tu número.",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "{{situation}}" },
        { p: "{{action}}" },
        { button: "Abrir Eccos" },
        { p: "¿Te has atascado? Responde a este email y te ayudo yo mismo." },
      ],
    },
    "funnel-cancelled": {
      subject: "¿Te ha faltado algo en Eccos?",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "He visto que has cancelado la suscripción. Todo sigue funcionando hasta que termine el periodo que ya has pagado." },
        { p: "Me gustaría entender un poco mejor el motivo, para poder mejorar Eccos. ¿Te ha faltado algo o hay algo que te haya resultado complicado al usarlo?" },
        { p: "Cualquier detalle me ayuda, aunque sea una línea 😄" },
      ],
    },
    "funnel-never-activated": {
      subject: "Tu número se pausa en 2 días. ¿Te ayudo?",
      preheader: "Normalmente falta un paso pequeño.",
      blocks: [
        { p: "Hola {{name}}," },
        {
          p: "Conectaste **{{phone}}** el {{connected_on}}, pero todavía no ha pasado ningún mensaje por Eccos. Normalmente falta un paso pequeño.",
        },
        { p: "El **{{pauses_on}}** el número se pausará. Hasta entonces puedes terminar la configuración. Lleva unos minutos." },
        { button: "Terminar la configuración" },
        { p: "O respóndeme y cuéntame qué querías hacer con él. Te indico el paso que toca." },
      ],
    },
  },
};
