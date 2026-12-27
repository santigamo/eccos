import { plural } from "../../i18n/format";
import type { SettingsCopy } from "./en";

export const it: SettingsCopy = {
  page: { title: "Impostazioni", kicker: "Configurazione" },

  adminOnly: {
    title: "Gestito da un proprietario o admin",
    detail: (billing: boolean) =>
      `Un proprietario o admin di questo spazio di lavoro gestisce ${billing ? "la fatturazione e la cronologia delle conversazioni" : "la cronologia delle conversazioni"}.`,
  },

  workspace: {
    title: "Spazio di lavoro",
    description: "I tuoi numeri, le chiavi e i log appartengono a questo spazio di lavoro. L'assistenza ti chiederà il suo ID account.",
    name: "Nome",
    rename: "Rinomina",
    save: "Salva",
    saving: "Salvataggio…",
    cancel: "Annulla",
    accountId: "ID account",
    yourRole: "Il tuo ruolo",
    renameRetry: "Al momento non è stato possibile rinominare lo spazio di lavoro. Riprova.",
    copy: { copy: "Copia", copied: "Copiato", failed: "Copia non riuscita" },
  },

  retention: {
    title: "Cronologia delle conversazioni",
    description:
      "Per quanto tempo Eccos conserva conversazioni e contatti. Il breve buffer usato per l'inoltro è separato e non viene toccato.",
    label: "Conserva le conversazioni",
    forever: "Conserva per sempre",
    afterDays: (days: number) => `Elimina dopo ${plural("it", days, { one: `${days} giorno`, other: `${days} giorni` })}`,
    afterYears: (years: number) => `Elimina dopo ${plural("it", years, { one: `${years} anno`, other: `${years} anni` })}`,
    olderDeleted: "Le conversazioni e i contatti più vecchi vengono eliminati per ogni numero di questo spazio di lavoro.",
    save: "Salva",
    saving: "Salvataggio…",
    inactive: "Questa impostazione non ha effetto mentre lo spazio di lavoro è in solo inoltro: non ci sono conversazioni da conservare.",
  },

  storage: {
    title: "Archiviazione dei messaggi",
    description: "Se Eccos conserva le tue conversazioni o inoltra soltanto i messaggi al tuo webhook.",
    mode: "Modalità",
    modes: { full: "Conserva le conversazioni", relay: "Solo inoltro" },
    detail: {
      full: "Conversazioni, contatti e file sono conservati in Eccos.",
      relay:
        "I messaggi vengono inoltrati al tuo webhook ed Eccos non conserva conversazioni, contatti o file. Conserva però ID, tipo, stato, orari e codici di errore di ogni messaggio.",
    },
    purging: "Eliminazione in corso: Eccos sta eliminando ciò che conservava prima. Questa pagina si aggiorna quando ha finito.",
    purgeBackground: "Eccos sta ancora eliminando ciò che conservava prima. Può volerci un po', ma continua in background: non serve restare su questa pagina.",
    purgeUnread: "Non è stato possibile verificare se l'eliminazione è terminata. Se non lo è, continua in background.",
    checkAgain: "Verifica di nuovo",
    purged: "Ciò che Eccos conservava prima è stato eliminato.",
    ownerOnly: "Solo un proprietario di questo spazio di lavoro può cambiarla.",
    turnOn: "Attiva solo inoltro",
    turnOff: "Conserva di nuovo le conversazioni",
    unreadable: "Impossibile leggere la modalità di archiviazione.",
    retry: "Riprova",
    cancel: "Annulla",
    failed: "Impossibile confermare la modifica. Riprova.",
    on: {
      title: "Attivare solo inoltro?",
      deleted: "Conversazioni, contatti, foto, note vocali e file conservati in Eccos vengono eliminati per sempre.",
      stops: (scheduled: number, running: number) =>
        `${plural("it", scheduled, { one: `Viene annullato ${scheduled} invio programmato in attesa`, other: `Vengono annullati ${scheduled} invii programmati in attesa` })} e ${plural("it", running, { one: `si ferma ${running} invio di massa in corso`, other: `si fermano ${running} invii di massa in corso` })}.`,
      meanwhile: "Finché è attivo, in Eccos non ci sono conversazioni, invii programmati o invii di massa.",
      still: "I messaggi continuano ad arrivare al tuo webhook e puoi continuare a inviare.",
      stillSends: "Puoi continuare a inviare.",
      reconnect: "I tuoi numeri non devono ricollegarsi.",
      noWebhook:
        "Non tutti i numeri hanno un webhook. I messaggi a un numero che non ce l'ha non sarebbero conservati da nessuna parte: quelli non consegnati vengono scartati circa 72 ore dopo l'arrivo.",
      checking: "Verifica di cosa si fermerebbe…",
      checkFailed: "Impossibile verificare cosa si fermerebbe.",
      confirm: "Elimina e attiva",
      saving: "Attivazione…",
    },
    off: {
      title: "Conservare di nuovo le conversazioni?",
      stores: "Da questo momento Eccos conserva di nuovo le conversazioni.",
      gone: "Niente di ciò che è stato eliminato ritorna, nemmeno la cronologia importata dall'app WhatsApp Business.",
      confirm: "Conserva le conversazioni",
      saving: "Disattivazione…",
    },
  },

  relay: {
    label: "SOLO INOLTRO",
    link: "Cambiala in Impostazioni",
    screens: {
      conversations: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi qui non ci sono conversazioni né contatti.",
      events: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi gli eventi mostrano tipo, orari, ID e codici di errore.",
      messages: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi i messaggi mostrano stato, orari, ID e codici di errore.",
      deliveries:
        "Questo spazio di lavoro non conserva il contenuto dei messaggi: quello di un lotto viene eliminato quando il tuo server lo accetta, o circa 72 ore dopo l'arrivo.",
      scheduled: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi non si può programmare nulla.",
      broadcasts: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi non può fare invii di massa.",
      test: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi questa prova non può sapere quando arriva il tuo.",
      send: "Questo spazio di lavoro non conserva il contenuto dei messaggi, quindi questo test può seguire solo il messaggio che invii da qui.",
    },
  },
};
