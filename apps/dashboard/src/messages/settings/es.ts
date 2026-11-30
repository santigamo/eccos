import { plural } from "../../i18n/format";
import type { SettingsCopy } from "./en";

export const es: SettingsCopy = {
  page: { title: "Ajustes", kicker: "Configuración" },

  adminOnly: {
    title: "Lo gestiona un propietario o admin",
    detail: (billing: boolean) =>
      `Un propietario o admin de este espacio de trabajo gestiona ${billing ? "la facturación y el historial de conversaciones" : "el historial de conversaciones"}.`,
  },

  workspace: {
    title: "Espacio de trabajo",
    description: "Tus números, claves y registros pertenecen a este espacio de trabajo. Soporte te pedirá su ID de cuenta.",
    name: "Nombre",
    rename: "Renombrar",
    save: "Guardar",
    saving: "Guardando…",
    cancel: "Cancelar",
    accountId: "ID de cuenta",
    yourRole: "Tu rol",
    renameRetry: "No se pudo cambiar el nombre del espacio de trabajo ahora mismo. Inténtalo de nuevo.",
    copy: { copy: "Copiar", copied: "Copiado", failed: "No se pudo copiar" },
  },

  retention: {
    title: "Historial de conversaciones",
    description:
      "Cuánto tiempo guarda Eccos las conversaciones y los contactos. El búfer breve que se usa para reenviar es aparte y no se ve afectado.",
    label: "Conservar conversaciones",
    forever: "Conservar para siempre",
    afterDays: (days: number) => `Borrar tras ${plural("es", days, { one: `${days} día`, other: `${days} días` })}`,
    olderDeleted: "Las conversaciones y los contactos más antiguos se borran en todos los números de este espacio de trabajo.",
    save: "Guardar",
    saving: "Guardando…",
  },
};
