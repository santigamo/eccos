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
      "Por quanto tempo o Eccos guarda conversas e contatos. O buffer curto usado no reenvio é separado e não é afetado.",
    label: "Guardar conversas",
    forever: "Guardar para sempre",
    afterDays: (days: number) => `Apagar após ${plural("pt", days, { one: `${days} dia`, other: `${days} dias` })}`,
    afterYears: (years: number) => `Apagar após ${plural("pt", years, { one: `${years} ano`, other: `${years} anos` })}`,
    olderDeleted: "As conversas e os contatos mais antigos são apagados em todos os números deste espaço de trabalho.",
    save: "Salvar",
    saving: "Salvando…",
    inactive: "Esta configuração não tem efeito enquanto o espaço de trabalho está em somente reenvio: não há conversas para guardar.",
  },

  storage: {
    title: "Armazenamento de mensagens",
    description: "Se o Eccos guarda as suas conversas ou apenas reenvia as mensagens para o seu webhook.",
    mode: "Modo",
    modes: { full: "Guarda as conversas", relay: "Somente reenvio" },
    detail: {
      full: "Conversas, contatos e arquivos ficam guardados no Eccos.",
      relay:
        "As mensagens são reenviadas para o seu webhook e o Eccos não guarda conversas, contatos nem arquivos. Ele guarda, sim, o ID, o tipo, o status, os horários e os códigos de erro de cada mensagem.",
    },
    purging: "Exclusão em andamento: o Eccos está apagando o que guardava antes. Esta página é atualizada quando terminar.",
    purgeBackground: "O Eccos ainda está apagando o que guardava antes. Pode demorar um pouco, mas continua em segundo plano: você não precisa ficar nesta página.",
    purgeUnread: "Não foi possível verificar se a exclusão terminou. Se ainda não terminou, ela continua em segundo plano.",
    checkAgain: "Verificar de novo",
    purged: "O que o Eccos guardava antes foi apagado.",
    ownerOnly: "Só um proprietário deste espaço de trabalho pode mudar isso.",
    turnOn: "Ativar somente reenvio",
    turnOff: "Voltar a guardar conversas",
    unreadable: "Não foi possível ler o modo de armazenamento.",
    retry: "Tentar de novo",
    cancel: "Cancelar",
    failed: "Não foi possível confirmar a mudança. Tente de novo.",
    on: {
      title: "Ativar somente reenvio?",
      deleted: "As conversas, os contatos, as fotos, as mensagens de voz e os arquivos guardados no Eccos são apagados para sempre.",
      stops: (scheduled: number, running: number) =>
        `${plural("pt", scheduled, { zero: "0 envios agendados pendentes são cancelados", one: `${scheduled} envio agendado pendente é cancelado`, other: `${scheduled} envios agendados pendentes são cancelados` })} e ${plural("pt", running, { zero: "0 transmissões em andamento param", one: `${running} transmissão em andamento para`, other: `${running} transmissões em andamento param` })}.`,
      meanwhile: "Enquanto estiver ativo, não há conversas, envios agendados nem transmissões no Eccos.",
      still: "As mensagens continuam chegando ao seu webhook e você pode continuar enviando.",
      stillSends: "Você pode continuar enviando.",
      reconnect: "Os seus números não precisam se reconectar.",
      noWebhook:
        "Nem todos os números têm webhook. As mensagens para um número sem webhook não ficariam guardadas em lugar nenhum: as não entregues são descartadas cerca de 72 horas depois de chegar.",
      checking: "Verificando o que pararia…",
      checkFailed: "Não foi possível verificar o que pararia.",
      confirm: "Apagar e ativar",
      saving: "Ativando…",
    },
    off: {
      title: "Voltar a guardar conversas?",
      stores: "O Eccos volta a guardar conversas a partir deste momento.",
      gone: "Nada do que foi apagado volta, nem o histórico importado do app WhatsApp Business.",
      confirm: "Guardar conversas",
      saving: "Desativando…",
    },
  },

  relay: {
    label: "SOMENTE REENVIO",
    link: "Mudar em Configurações",
    screens: {
      conversations: "Este espaço de trabalho não guarda o conteúdo das mensagens, então não há conversas nem contatos aqui.",
      events: "Este espaço de trabalho não guarda o conteúdo das mensagens, então os eventos mostram tipo, horários, IDs e códigos de erro.",
      messages: "Este espaço de trabalho não guarda o conteúdo das mensagens, então as mensagens mostram status, horários, IDs e códigos de erro.",
      deliveries:
        "Este espaço de trabalho não guarda o conteúdo das mensagens: o de um lote é apagado quando o seu servidor o aceita, ou cerca de 72 horas depois de chegar.",
      scheduled: "Este espaço de trabalho não guarda o conteúdo das mensagens, então nada pode ser agendado.",
      broadcasts: "Este espaço de trabalho não guarda o conteúdo das mensagens, então não pode enviar transmissões.",
      test: "Este espaço de trabalho não guarda o conteúdo das mensagens, então este teste não consegue saber quando a sua chega.",
      send: "Este espaço de trabalho não guarda o conteúdo das mensagens, então este teste só consegue acompanhar a mensagem que você enviar daqui.",
    },
  },
};
