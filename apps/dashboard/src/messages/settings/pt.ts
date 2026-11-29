import { plural } from "../../i18n/format";
import type { SettingsCopy } from "./en";

export const pt: SettingsCopy = {
  page: { title: "Configurações", kicker: "Configuração" },

  adminOnly: {
    title: "Gerenciado por um proprietário ou admin",
    detail: (billing: boolean) =>
      `Um proprietário ou admin deste espaço de trabalho gerencia ${billing ? "a cobrança e o histórico de conversas" : "o histórico de conversas"}.`,
  },

  workspace: {
    title: "Espaço de trabalho",
    description: "Seus números, chaves e registros pertencem a este espaço de trabalho. O suporte vai pedir o ID da conta dele.",
    name: "Nome",
    rename: "Renomear",
    save: "Salvar",
    saving: "Salvando…",
    cancel: "Cancelar",
    accountId: "ID da conta",
    yourRole: "Sua função",
    renameRetry: "Não foi possível renomear o espaço de trabalho agora. Tente de novo.",
    copy: { copy: "Copiar", copied: "Copiado", failed: "Falha ao copiar" },
  },

  retention: {
    title: "Histórico de conversas",
    description:
      "Por quanto tempo o Eccos guarda conversas e contatos. O buffer curto usado no encaminhamento é separado e não é afetado.",
    label: "Guardar conversas",
    forever: "Guardar para sempre",
    afterDays: (days: number) => `Apagar após ${plural("pt", days, { one: `${days} dia`, other: `${days} dias` })}`,
    olderDeleted: "As conversas e os contatos mais antigos são apagados em todos os números deste espaço de trabalho.",
    save: "Salvar",
    saving: "Salvando…",
  },
};
