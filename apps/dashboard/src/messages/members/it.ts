import { plural } from "../../i18n/format";
import type { MembersCopy } from "./en";

export const it: MembersCopy = {
  page: {
    title: "Membri",
    kicker: "Spazio di lavoro",
    invite: "Invita un membro",
    pending: "Inviti in sospeso",
  },

  roles: { owner: "Proprietario", admin: "Admin", operator: "Operatore", viewer: "Lettore" },
  roleLines: {
    admin: "Gestisce numeri, chiavi API, fatturazione e membri.",
    operator: "Legge e risponde alle conversazioni.",
    viewer: "Può solo leggere.",
  },
  roleSentence: (who: string, role: string) => `${who} è ${role}.`,
  current: "Attuale",
  you: "Tu",
  noValue: "—",

  members: {
    member: "Membro",
    role: "Ruolo",
    joined: "Iscritto dal",
    actions: "Azioni",
    actionsFor: (who: string) => `Azioni per ${who}`,
    changeRole: "Cambia ruolo",
    remove: "Rimuovi",
  },

  invitations: {
    empty: "Nessun invito in sospeso",
    emptyBody: (days: number) =>
      `Un invito invia via email un link per entrare in questo spazio di lavoro con il ruolo che scegli. Vale ${plural("it", days, { one: `${days} giorno`, other: `${days} giorni` })}, per chi accede con quell'indirizzo.`,
    email: "Email",
    role: "Ruolo",
    invitedBy: "Invitato da",
    expires: "Scade",
    actions: "Azioni",
    actionsFor: (email: string) => `Azioni per l'invito a ${email}`,
    resend: "Reinvia",
    cancel: "Annulla invito",
  },

  expiry: {
    expired: "Scaduto",
    inDays: (days: number) => `tra ${plural("it", days, { one: `${days} giorno`, other: `${days} giorni` })}`,
    inHours: (hours: number) => `tra ${hours} h`,
    inMinutes: (minutes: number) => `tra ${minutes} min`,
  },

  invite: {
    title: "Invita un membro",
    description: (days: number) =>
      `Riceverà un'email con un link per entrare in questo spazio di lavoro. Vale ${plural("it", days, { one: `${days} giorno`, other: `${days} giorni` })}.`,
    email: "Email",
    emailPlaceholder: "nome@azienda.com",
    emailProblem: "Inserisci un indirizzo email completo, come nome@azienda.com.",
    role: "Ruolo",
    send: "Invia invito",
    sending: "Invio in corso…",
  },

  changeRole: {
    title: "Cambia ruolo",
    newRole: "Nuovo ruolo",
    save: "Cambia ruolo",
    saving: "Salvataggio…",
    cancel: "Annulla",
    fromAdmin: "Smette di gestire numeri, chiavi API, fatturazione e membri, e il link di connessione che ha creato smette di funzionare.",
    toAdmin: "Gestirà numeri, chiavi API, fatturazione e membri.",
  },

  remove: {
    title: (who: string) => `Rimuovere ${who}?`,
    lines: {
      access: "Il suo accesso termina alla richiesta successiva.",
      keys: "Le chiavi API che ha creato continuano a funzionare. Revocale in Chiavi API se devono smettere.",
      invitations: "Gli inviti che ha mandato e che sono ancora in sospeso vengono annullati.",
      link: "Il link di connessione che ha creato smette di funzionare.",
    },
    confirm: "Rimuovi membro",
    removing: "Rimozione…",
    cancel: "Annulla",
  },

  errors: {
    retry: "Al momento non è stato possibile aggiornare i membri dello spazio di lavoro. Riprova.",
    signedOut: "La tua sessione è scaduta. Accedi di nuovo per gestire i membri.",
    askToManage: "Chiedi a un proprietario o admin di questo spazio di lavoro di gestire i membri.",
    memberGone: "Questa persona non è più membro di questo spazio di lavoro. Ricarica per vedere l'elenco aggiornato.",
    invitationGone: "Questo invito non è più in sospeso. Ricarica per vedere l'elenco aggiornato.",
    ownerProtected: "Solo un proprietario può modificare o rimuovere un altro proprietario.",
    lastOwner: "Uno spazio di lavoro mantiene il suo proprietario, che non può essere rimosso né declassato. Per trasferire la proprietà, contatta l'assistenza.",
    roleNotOffered: "Il ruolo di questo invito non può più essere assegnato. Annullalo e invita di nuovo.",
    rateLimited: "Hai inviato molti inviti nell'ultima ora. Riprova più tardi.",
    alreadyMember: "Questa persona è già membro di questo spazio di lavoro.",
    alreadyInvited: "Questo indirizzo ha già un invito in sospeso. Reinvialo dall'elenco qui sotto.",
    invitationLimit: "Questo spazio di lavoro ha troppi inviti in sospeso. Annullane qualcuno prima.",
    membershipLimit: "Questo spazio di lavoro non può accogliere altri membri.",
  },

  accept: {
    documentTitle: "Accetta l'invito · Eccos",
    title: "Accetta l'invito",
    kicker: "Inviti",
    fallbackName: "lo spazio di lavoro",
    joinedTitle: (name: string) => `Sei già in ${name}`,
    joinTitle: (name: string) => `Entra in ${name}`,
    joinedBody: "Il tuo invito è stato accettato. Apri lo spazio di lavoro per continuare.",
    joinBody: "Accettando, vieni aggiunto a questo spazio di lavoro esistente e alle sue risorse. Non viene creato nessun nuovo spazio.",
    retryTitle: "Non è stato possibile caricare questo invito",
    retryBody: "L'invito non è stato controllato. Riprova tra un momento.",
    unavailableTitle: "Questo invito non può essere aperto",
    missingTitle: "Nessun invito in questo link",
    openLink: "Apri il link dall'email dell'invito, con l'accesso fatto con l'indirizzo a cui è stato inviato.",
    open: "Apri lo spazio di lavoro",
    opening: "Apertura…",
    accept: "Accetta l'invito",
    accepting: "Accettazione…",
    tryAgain: "Riprova",
    signedInAs: "Accesso eseguito come",
    signOut: "Esci",
    signingOut: "Uscita in corso…",
    createInstead: "Crea invece uno spazio di lavoro",
    errors: {
      retry: "Qualcosa è andato storto con questo invito. Riprova.",
      badLink: "Questo link è incompleto. Riaprilo dall'email del tuo invito.",
      unavailable:
        "Questo invito non è disponibile per l'account con cui hai effettuato l'accesso. Potrebbe essere scaduto o essere stato inviato a un altro indirizzo email.",
      noLongerValid: "Questo invito non è più valido. Chiedine uno nuovo.",
      unverified: "Verifica il tuo indirizzo email, poi riapri il link dell'invito.",
      membershipLimit: "Questo spazio di lavoro al momento non può accogliere altri membri. Dillo a chi ti ha invitato.",
      signedOut: "La tua sessione è scaduta. Accedi di nuovo per accettare l'invito.",
      signOutRetry: "Al momento non è stato possibile uscire. Riprova.",
    },
  },
};
