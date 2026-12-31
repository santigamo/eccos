import { AUTH_LINK_EXPIRY } from "../../lib/auth-link-expiry";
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
        "1690114": "Sembra che Meta non abbia voluto creare un altro portfolio aziendale per il tuo account Facebook. Di solito, scegliendo quello che hai già, si collega al tentativo successivo.",
      },
    },
    alert: {
      situation: {
        send_blocked: (phone, code) => `Meta sta rifiutando i messaggi che invia ${phone}${code ? ` (errore #${code})` : ""}, quindi non parte niente di ciò che invii da Eccos.`,
        access_denied: (phone) =>
          `Meta risponde ai messaggi che invia ${phone} con "Access denied" (#131005), e non sembra la restrizione di 24 ore dell'app WhatsApp Business.`,
        webhook_failing: (phone) => `L'indirizzo del tuo strumento continua a rifiutare i messaggi che Eccos gli inoltra da ${phone}. Sono salvati.`,
        waba_disconnected: (phone, code) =>
          code === "coexistence_lapsed"
            ? `${phone} è uscito dalla WhatsApp Cloud API, probabilmente perché l'app WhatsApp Business non viene aperta da giorni. Apri l'app WhatsApp Business o ricollega il numero in Eccos per riprendere.`
            : `${phone} non è più collegato a Eccos, quindi non entrano né escono messaggi.`,
        connect_failed: (_phone, code) => `Meta ha fermato i tuoi ultimi due tentativi di collegare un numero${code ? ` (errore #${code})` : ""}.`,
      },
      action: {
        send_blocked: "I passaggi per risolverlo in Meta sono sul tuo numero, in Eccos.",
        access_denied: "Spesso il metodo di pagamento dell'account è ancora legato a un fornitore precedente. I messaggi non inviati sono in Eccos.",
        webhook_failing: "Quando tornerà a rispondere, puoi inoltrarli di nuovo da Eccos.",
        waba_disconnected: "Ricollegarlo richiede un paio di minuti.",
        connect_failed: "Riprova da Numeri in Eccos: se Meta mostra di nuovo l'errore, Eccos ti dice come risolverlo.",
      },
      owner: (name, id) => `Sistema la fatturazione nel portfolio ${name ? `${name} (ID ${id})` : `con ID ${id}`}, quello che possiede questo account WhatsApp.`,
    },
  },

  account: {
    greeting: "Ciao {{name}},",
    pasteLink: "Se il pulsante non funziona, incolla questo nel browser:",
    invitedBy: "Invito di",
    tagline: "Eccos &middot; l'API ufficiale di WhatsApp Cloud, su un'infrastruttura tua.",
  },

  accountTemplates: {
    "verify-email": {
      subject: "Verifica la tua email di Eccos",
      title: "Verifica la tua email di Eccos",
      preheader: `Conferma questo indirizzo per completare la configurazione del tuo account Eccos. Il link è valido per ${AUTH_LINK_EXPIRY.it}.`,
      heading: "Verifica la tua email",
      intro: `Conferma questo indirizzo per completare la configurazione del tuo account Eccos. Il link qui sotto è valido per ${AUTH_LINK_EXPIRY.it}.`,
      button: "Verifica la mia email",
      notice: "Se non ti sei registrato su Eccos, ignora questa email. L'account non si può usare senza questa conferma.",
      text: `ECCOS

Ciao {{name}},

Conferma questo indirizzo per completare la configurazione del tuo
account Eccos. Il link qui sotto è valido per ${AUTH_LINK_EXPIRY.it}.

{{url}}

Se non ti sei registrato su Eccos, ignora questa email. L'account non
si può usare senza questa conferma.

Eccos: l'API ufficiale di WhatsApp Cloud, su un'infrastruttura tua.
`,
    },
    "reset-password": {
      subject: "Reimposta la tua password di Eccos",
      title: "Reimposta la tua password di Eccos",
      preheader: `Scegli una nuova password per il tuo account Eccos. Il link è valido per ${AUTH_LINK_EXPIRY.it}.`,
      heading: "Reimposta la tua password",
      intro: `Qualcuno ha chiesto di reimpostare la password del tuo account Eccos. Se sei stato tu, scegline una nuova con il link qui sotto: è valido per ${AUTH_LINK_EXPIRY.it}.`,
      button: "Scegli una nuova password",
      notice: "Se non l'hai chiesto tu, ignora questa email. La tua password resta com'è.",
      text: `ECCOS

Ciao {{name}},

Qualcuno ha chiesto di reimpostare la password del tuo account Eccos.
Se sei stato tu, scegline una nuova con il link qui sotto: è valido
per ${AUTH_LINK_EXPIRY.it}.

{{url}}

Se non l'hai chiesto tu, ignora questa email. La tua password resta
com'è.

Eccos: l'API ufficiale di WhatsApp Cloud, su un'infrastruttura tua.
`,
    },
    "invite-member": {
      subject: "{{inviter_name}} ti ha invitato in {{workspace}} su Eccos",
      title: "Sei stato invitato in uno spazio di lavoro su Eccos",
      preheader: "{{inviter_name}} ti ha invitato nello spazio di lavoro {{workspace}} su Eccos.",
      heading: "{{inviter_name}} ti ha invitato in {{workspace}}",
      intro: "Eccos è la console per operatori dell'API ufficiale di WhatsApp Cloud. Accettando l'invito avrai accesso allo spazio di lavoro {{workspace}}.",
      button: "Accetta l'invito",
      extra: "Per accettare ti serve un account Eccos con questo indirizzo email. Puoi crearlo dalla stessa pagina.",
      notice: "Se non conosci {{inviter_name}}, ignora questa email. Non succede nulla finché l'invito non viene accettato.",
      text: `ECCOS

{{inviter_name}} ti ha invitato in {{workspace}}

Eccos è la console per operatori dell'API ufficiale di WhatsApp Cloud.
Accettando l'invito avrai accesso allo spazio di lavoro {{workspace}}.

INVITO DI
{{inviter_name}}
{{inviter_email}}

Accetta l'invito:
{{accept_url}}

Per accettare ti serve un account Eccos con questo indirizzo email.
Puoi crearlo dalla stessa pagina.

Se non conosci {{inviter_name}}, ignora questa email. Non succede nulla
finché l'invito non viene accettato.

Eccos: l'API ufficiale di WhatsApp Cloud, su un'infrastruttura tua.
`,
    },
    "two-factor-code": {
      subject: "Il tuo codice per configurare la verifica in due passaggi",
      title: "Il tuo codice per configurare la verifica in due passaggi",
      preheader: "Il tuo codice per configurare la verifica in due passaggi. Valido per 10 minuti.",
      heading: "Configura la verifica in due passaggi",
      intro: "Usa questo codice per configurare la verifica in due passaggi sul tuo account Eccos. È valido per 10 minuti e funziona una sola volta.",
      notice: "Se non l'hai chiesto tu, qualcuno potrebbe conoscere la tua password. Cambiala e scrivi a santi@eccos.chat.",
      text: `ECCOS

Ciao {{name}},

Usa questo codice per configurare la verifica in due passaggi sul tuo account Eccos:

{{code}}

È valido per 10 minuti e funziona una sola volta.

Se non l'hai chiesto tu, qualcuno potrebbe conoscere la tua password.
Cambiala e scrivi a santi@eccos.chat.

Eccos: l'API ufficiale di WhatsApp Cloud, su un'infrastruttura tua.
`,
    },
    "two-factor-changed": {
      subject: "La verifica in due passaggi del tuo account Eccos è cambiata",
      title: "La verifica in due passaggi del tuo account Eccos è cambiata",
      preheader: "Una modifica alla verifica in due passaggi del tuo account Eccos.",
      heading: "La verifica in due passaggi è cambiata",
      intro: "{{change}}",
      notice: "Se sei stato tu, non devi fare nulla. Se non sei stato tu, reimposta la password e scrivi a santi@eccos.chat.",
      text: `ECCOS

Ciao {{name}},

{{change}}

Se sei stato tu, non devi fare nulla. Se non sei stato tu, reimposta la
password e scrivi a santi@eccos.chat.

Eccos: l'API ufficiale di WhatsApp Cloud, su un'infrastruttura tua.
`,
    },
  },

  templates: {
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
    "funnel-not-connected": {
      subject: "Ti aiuto a collegare il tuo numero?",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "Sono Santi, ho creato Eccos. Grazie per avergli dato una possibilità 😄" },
        {
          p: "Ho visto che non hai ancora collegato il tuo numero WhatsApp. Si fa dal browser, meglio da un computer: [apri Numeri]({{url}}) e segui i passaggi. Il primo numero lo colleghi senza carta e paghi solo quando funziona.",
          text: "Ho visto che non hai ancora collegato il tuo numero WhatsApp. Si fa dal browser, meglio da un computer: apri Numeri ({{url}}) e segui i passaggi. Il primo numero lo colleghi senza carta e paghi solo quando funziona.",
        },
        { p: "Se non era quello che cercavi, mi aiuta sapere anche questo. Cosa potrei fare per rendertelo più facile da usare?" },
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
    "funnel-activation-nudge": {
      subject: "Il tuo numero è collegato. Vediamo se funziona?",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "Il tuo numero {{phone}} è collegato a Eccos, ma non ci è ancora passato nessun messaggio." },
        {
          p: "La prova più veloce richiede un minuto: [scrivi un WhatsApp al tuo numero e rispondi da Eccos]({{url}}). Quando ti arriva la risposta, funziona.",
          text: "La prova più veloce richiede un minuto: scrivi un WhatsApp al tuo numero e rispondi da Eccos. Quando ti arriva la risposta, funziona: {{url}}",
        },
        { p: "Hai incontrato un intoppo? Rispondi a questa email e ti aiuto io di persona." },
      ],
    },
    "funnel-alert": {
      subject: "Il tuo numero WhatsApp ha bisogno di un controllo",
      preheader: "Una breve nota sul tuo numero.",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "{{situation}}" },
        { p: "{{action}}" },
        { button: "Apri Eccos" },
        { p: "Hai incontrato un intoppo? Rispondi a questa email e ti aiuto io di persona." },
      ],
    },
    "funnel-cancelled": {
      subject: "Mancava qualcosa in Eccos?",
      blocks: [
        { p: "Ciao {{name}}," },
        { p: "Ho visto che hai annullato l'abbonamento. Tutto continua a funzionare fino alla fine del periodo che hai già pagato." },
        { p: "Mi piacerebbe capire un po' meglio il motivo, per poter migliorare Eccos. Mancava qualcosa o hai trovato qualcosa di difficile da usare?" },
        { p: "Qualsiasi dettaglio mi aiuta, anche solo una riga 😄" },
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
