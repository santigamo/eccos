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
    olderDeleted: "Le conversazioni e i contatti più vecchi vengono eliminati per ogni numero di questo spazio di lavoro.",
    save: "Salva",
    saving: "Salvataggio…",
  },
};
