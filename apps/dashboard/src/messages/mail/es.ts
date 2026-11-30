import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";
import { INVITATION_LIFETIME_DAYS } from "../../lib/invitation-expiry";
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
      },
    },
  },

  templates: {
    "verify-email": {
      subject: "Verifica tu email en Eccos",
      preheader: "Confirma tu dirección para terminar de crear tu cuenta.",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "Confirma tu dirección de email para terminar de crear tu cuenta de Eccos." },
        { button: "Verificar email" },
        { p: `El enlace es válido durante ${AUTH_LINK_EXPIRY.es}. Si no has creado una cuenta, puedes ignorar este email.` },
      ],
    },
    "reset-password": {
      subject: "Restablece tu contraseña de Eccos",
      preheader: "Usa este enlace para elegir una contraseña nueva.",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "Hemos recibido una solicitud para restablecer la contraseña de tu cuenta de Eccos." },
        { button: "Restablecer contraseña" },
        { p: `El enlace es válido durante ${AUTH_LINK_EXPIRY.es}. Si no lo has pedido tú, ignora este email: tu contraseña no cambia.` },
      ],
    },
    "invite-member": {
      subject: "{{inviter_name}} te ha invitado a {{workspace}} en Eccos",
      preheader: "Acepta la invitación para unirte al espacio de trabajo.",
      blocks: [
        { p: "Hola," },
        { p: "{{inviter_name}} ({{inviter_email}}) te ha invitado a unirte a **{{workspace}}** en Eccos." },
        { button: "Aceptar invitación" },
        {
          p: `Inicia sesión, o crea una cuenta con esta dirección de email, para aceptarla. La invitación es válida durante ${INVITATION_LIFETIME_DAYS} días.`,
        },
      ],
    },
    "two-factor-code": {
      subject: "Tu código de verificación de Eccos",
      preheader: "Usa este código para activar la verificación en dos pasos.",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "Usa este código para configurar la verificación en dos pasos en tu cuenta de Eccos:" },
        { code: "{{code}}" },
        { p: "Funciona una sola vez y caduca en 10 minutos. Si no lo has pedido tú, ignora este email." },
      ],
    },
    "two-factor-changed": {
      subject: "Ha cambiado la verificación en dos pasos de tu cuenta de Eccos",
      preheader: "Se ha hecho un cambio en tu segundo factor.",
      blocks: [
        { p: "Hola {{name}}," },
        { p: "{{change}}" },
        { p: "Si has sido tú, no hay nada más que hacer. Si no, restablece tu contraseña ahora y responde a este email." },
      ],
    },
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
          p: "Si no te suscribes, no se borra nada. Se detiene el envío y los mensajes nuevos no se pasan a tu herramienta hasta que te suscribas.",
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
          p: "Tu periodo de configuración termina mañana, **{{window_ends}}**. A partir de entonces, Eccos deja de enviar y deja de pasar los mensajes nuevos a tu herramienta.",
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
        { list: "Qué se ha detenido", items: ["El envío de mensajes a través de Eccos.", "El paso de los mensajes nuevos a tu herramienta."] },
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
