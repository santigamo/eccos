import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";
import { INVITATION_LIFETIME_DAYS } from "../../lib/invitation-expiry";
import type { MailCopy } from "./en";

/** Italian uses tu. The funnel emails are Santi's own notes: short, cordial, concrete. */
export const it: MailCopy = {
  founder: "Fondatore di Eccos",
  fallbackName: "a tutti",
  moment: (day, time) => `${day} alle ${time}`,
  yourNumber: "il tuo numero",

  twoFactorChange: {
    enabled: "La verifica in due passaggi è stata attivata.",
    disabled: "La verifica in due passaggi è stata disattivata.",
    "backup-codes": "Sono stati generati nuovi codici di backup e i vecchi non funzionano più.",
  },

  funnel: {
    firstMessage: {
      webhook: (time) => `Il tuo primo messaggio è arrivato oggi al tuo strumento tramite Eccos, alle ${time}.`,
      outbound: (time) => `Il tuo primo messaggio è passato oggi da Eccos, alle ${time}.`,
    },
    pausedOpening: {
      windowEnded: (time, phone) => `La tua finestra di configurazione è terminata oggi alle ${time}, quindi ${phone} è in pausa.`,
      neverActivated: (phone) => `Nessun messaggio è passato da ${phone} nei 14 giorni da quando l'hai collegato, quindi è in pausa.`,
    },
    recovery: {
      saw: "Ho visto che il tuo numero non è riuscito a collegarsi.",
      causes: {
        "3441067": "Sembra che un altro fornitore WhatsApp lo stia ancora trattenendo. Di solito, appena lo libera, si collega al tentativo successivo.",
        "3441069": "Sembra che il numero sia ancora in uso sull'app WhatsApp normale. Di solito, appena si libera lì, si collega al tentativo successivo.",
        "3441075": "Sembra che Meta abbia chiesto il PIN a 6 cifre che protegge il numero. Di solito, con il PIN a portata di mano, si collega al tentativo successivo.",
      },
    },
  },

  templates: {
    "verify-email": {
      subject: "Verifica la tua email su Eccos",
      preheader: "Conferma il tuo indirizzo per completare la creazione dell'account.",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "Conferma il tuo indirizzo email per completare la creazione dell'account Eccos." },
        { button: "Verifica email" },
        { p: `Il link è valido per ${AUTH_LINK_EXPIRY.it}. Se non hai creato un account, puoi ignorare questa email.` },
      ],
    },
    "reset-password": {
      subject: "Reimposta la tua password di Eccos",
      preheader: "Usa questo link per scegliere una nuova password.",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "Abbiamo ricevuto una richiesta per reimpostare la password del tuo account Eccos." },
        { button: "Reimposta password" },
        { p: `Il link è valido per ${AUTH_LINK_EXPIRY.it}. Se non l'hai chiesto tu, ignora questa email: la tua password resta com'è.` },
      ],
    },
    "invite-member": {
      subject: "{{inviter_name}} ti ha invitato in {{workspace}} su Eccos",
      preheader: "Accetta l'invito per entrare nello spazio di lavoro.",
      blocks: [
        { p: "Ciao," },
        { p: "{{inviter_name}} ({{inviter_email}}) ti ha invitato a entrare in **{{workspace}}** su Eccos." },
        { button: "Accetta l'invito" },
        {
          p: `Accedi, o crea un account con questo indirizzo email, per accettare. L'invito è valido per ${INVITATION_LIFETIME_DAYS} giorni.`,
        },
      ],
    },
    "two-factor-code": {
      subject: "Il tuo codice di verifica Eccos",
      preheader: "Usa questo codice per attivare la verifica in due passaggi.",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "Usa questo codice per configurare la verifica in due passaggi sul tuo account Eccos:" },
        { code: "{{code}}" },
        { p: "Funziona una volta sola e scade tra 10 minuti. Se non l'hai chiesto tu, ignora questa email." },
      ],
    },
    "two-factor-changed": {
      subject: "La verifica in due passaggi del tuo account Eccos è cambiata",
      preheader: "È stata fatta una modifica al tuo secondo fattore.",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "{{change}}" },
        { p: "Se sei stato tu, non devi fare altro. Se non sei stato tu, reimposta subito la password e rispondi a questa email." },
      ],
    },
    "funnel-recovery": {
      subject: "Qualche intoppo nel collegare il tuo numero?",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "Sono Santi, ho creato Eccos. Grazie per averlo provato 😄" },
        {
          p: "{{situation}} Puoi [riprendere da dove avevi lasciato]({{url}}) quando vuoi.",
          text: "{{situation}} Puoi riprendere da dove avevi lasciato quando vuoi: {{url}}",
        },
        {
          p: "Hai incontrato un intoppo? Rispondi a questa email e ti aiuto io di persona. E se Eccos non era quello che cercavi, anche questo mi è utile saperlo.",
        },
      ],
    },
    "funnel-activated": {
      subject: "Il tuo numero WhatsApp funziona",
      preheader: "Il tuo numero è configurato e funziona.",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "{{first_message}} Il tuo numero **{{phone}}** è configurato e funziona." },
        { p: "Hai 72 ore per continuare la configurazione, fino a **{{window_ends}}**." },
        {
          p: "Per tenerlo attivo dopo, l'abbonamento costa 5 € al mese per questo numero, IVA esclusa. Eccos non fa mai pagare per messaggio.",
        },
        { button: "Attiva l'abbonamento" },
        {
          p: "Se non ti abboni, non viene cancellato nulla. L'invio si ferma e i nuovi messaggi non vengono inoltrati al tuo strumento finché non ti abboni.",
        },
        { p: "Per qualsiasi dubbio, rispondi a questa email." },
      ],
    },
    "funnel-window-ending": {
      subject: "Restano 24 ore per tenere attivo il tuo numero",
      preheader: "La tua finestra di configurazione termina domani.",
      blocks: [
        { p: "Ciao {{name}}," },
        {
          p: "La tua finestra di configurazione termina domani, **{{window_ends}}**. Da quel momento Eccos smette di inviare e di inoltrare i nuovi messaggi al tuo strumento.",
        },
        { p: "I nuovi messaggi vengono comunque salvati, puoi continuare a leggerli in Eccos e il tuo numero resta registrato presso Meta." },
        { p: "Per tenere tutto attivo, l'abbonamento costa 5 € al mese, IVA esclusa." },
        { button: "Attiva l'abbonamento" },
        { p: "Se qualcosa ti frena, rispondimi e raccontamelo." },
      ],
    },
    "funnel-paused": {
      subject: "Il tuo numero è in pausa. Non si è perso nulla.",
      preheader: "I messaggi vengono ancora salvati. Abbonati per riprendere.",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "{{opening}}" },
        { list: "Cosa si è fermato", items: ["L'invio di messaggi tramite Eccos.", "L'inoltro dei nuovi messaggi al tuo strumento."] },
        {
          list: "Cosa funziona ancora",
          items: ["Ogni nuovo messaggio viene salvato.", "Puoi leggere tutto in Eccos.", "Il tuo numero resta registrato presso Meta."],
        },
        { p: "Quando ti abboni (5 € al mese, IVA esclusa), tutto riparte." },
        { button: "Attiva l'abbonamento" },
        { p: "Dopo, sei tu a scegliere se inviare i messaggi salvati al tuo strumento. Eccos non li invia mai da solo." },
        { p: "Per qualsiasi dubbio, rispondi a questa email." },
      ],
    },
    "funnel-never-activated": {
      subject: "Il tuo numero va in pausa tra 2 giorni. Posso aiutarti?",
      preheader: "Di solito manca un piccolo passaggio.",
      blocks: [
        { p: "Ciao {{name}}," },
        {
          p: "Hai collegato **{{phone}}** il {{connected_on}}, ma nessun messaggio è ancora passato da Eccos. Di solito manca un piccolo passaggio.",
        },
        { p: "Il **{{pauses_on}}** il numero verrà messo in pausa. Fino ad allora puoi completare la configurazione. Servono pochi minuti." },
        { button: "Completa la configurazione" },
        { p: "Oppure rispondimi e raccontami cosa volevi farci. Ti indico il passaggio giusto." },
      ],
    },
  },
};
