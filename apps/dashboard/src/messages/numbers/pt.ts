import type { ReactNode } from "react";
import { plural } from "../../i18n/format";
import type { NumbersCopy, UnconfirmedSyncs } from "./en";

const not = (hasNumber: boolean) => (hasNumber ? "Este número não está conectado" : "Esta conta não está conectada");
const notYet = (hasNumber: boolean) => (hasNumber ? "Este número ainda não está conectado" : "Esta conta ainda não está conectada");
const SYNC_NAMES: Record<UnconfirmedSyncs, string> = {
  contacts: "os contatos",
  history: "o histórico de conversas",
  both: "os contatos e o histórico de conversas",
};
const CONTACTS = "Seus contatos do app WhatsApp Business não foram importados";
const HISTORY = "Seu histórico de conversas do app WhatsApp Business não foi importado";
const CONTACTS_KEPT = " Eles continuam no app do seu celular.";
const HISTORY_KEPT = " Suas conversas anteriores continuam no app do seu celular, e Conversas mostra as mensagens daqui em diante.";

export const pt: NumbersCopy = {
  page: {
    title: "Números",
    kicker: "Conexão",
    firstRunTitle: "Conecte o WhatsApp",
    firstRunKicker: "Primeiros passos",
    addNumber: "+ Adicionar número",
    addTitle: "Adicionar outro número",
    addDescription: "As mesmas etapas do seu primeiro número. A Meta abre em uma janela própria.",
    askAnAdmin: "Peça a um proprietário ou admin deste espaço de trabalho que conecte um número.",
    notConnected: (id: string) => `O número ${id} não está conectado aqui, então não pode ser testado.`,
  },

  table: {
    number: "Número",
    reference: "Referência",
    status: "Status",
    capabilities: "Receber · Enviar · Histórico",
    nextStep: "Próximo passo",
    testSending: "Testar envio",
    howToFix: "Como resolver",
    actionsFor: (who: string) => `Ações de ${who}`,
    recheck: "Verificar de novo",
    recheckWho: (who: string) => `Verificar ${who} de novo`,
    removeNumber: "Remover número",
    reconnect: "Reconectar",
    remove: "Remover",
    removeWho: (label: string) => `Remover ${label}`,
    since: (stamp: string) => `Desde ${stamp}.`,
    checkNow: "Verificar agora",
    checkWho: (wabaId: string) => `Verificar agora se ${wabaId} tem um número de telefone`,
  },

  notes: {
    disconnected: "Desconectado da Meta",
    next: "Próximo passo",
    nextBody: (count: number, links: { conversations: ReactNode | null; target: ReactNode; key: ReactNode }): ReactNode[] => [
      count === 1 ? "Este número está ativo." : "Estes números estão ativos.",
      ...(links.conversations ? [" Responda aos clientes em ", links.conversations, "."] : []),
      " Para receber os eventos no seu próprio sistema, ",
      links.target,
      "; para enviar do seu servidor, ",
      links.key,
      ".",
    ],
    conversations: "Conversas",
    setTarget: "defina um destino de reenvio",
    createKey: "crie uma chave de API",
    pending: "Aguardando a Meta",
    pendingBody: (count: number) =>
      plural("pt", count, {
        one: "Este número está registrado, mas o Eccos ainda não terminou de inscrevê-lo nos webhooks da Meta. Ele continua tentando sozinho. Verificar de novo faz isso agora.",
        other: `${count} números estão registrados, mas o Eccos ainda não terminou de inscrevê-los nos webhooks da Meta. Ele continua tentando sozinho. Verificar de novo faz isso agora.`,
      }),
    awaitingPhone: "Aguardando um número de telefone",
    awaitingPhoneBody: (count: number) =>
      `${plural("pt", count, {
        one: "Uma conta do WhatsApp Business está conectada, mas ainda não tem número de telefone. Adicione um no Gerenciador do WhatsApp e ele vai aparecer aqui sozinho, sem precisar reconectar nada.",
        other: `${count} contas do WhatsApp Business estão conectadas, mas ainda não têm número de telefone. Adicione um a cada uma no Gerenciador do WhatsApp e elas vão aparecer aqui sozinhas, sem precisar reconectar nada.`,
      })} Se você acabou de adicionar um, verifique agora.`,
    failed: "A conexão falhou",
    notCoexistence: "Sem histórico do app WhatsApp Business",
    notCoexistenceBody: (count: number) =>
      plural("pt", count, {
        one: "Este número foi conectado como número do app WhatsApp Business, mas a Meta informa que ele não é. Ele envia e recebe normalmente; as conversas e os contatos que já tinha no app WhatsApp Business não foram sincronizados e não serão.",
        other: `${count} números foram conectados como números do app WhatsApp Business, mas a Meta informa que eles não são. Eles enviam e recebem normalmente; as conversas e os contatos que já tinham no app WhatsApp Business não foram sincronizados e não serão.`,
      }),
    unavailable: "Alguns dados do app WhatsApp Business não foram importados",
  },

  provisioning: {
    supportPhrase: "fale com o suporte do Eccos",
    refused: {
      contacts: {
        already_synced: `${CONTACTS}: a Meta permite essa importação só uma vez por número, e ela já foi usada. Para repetir a importação, fale com o suporte do Eccos.${CONTACTS_KEPT}`,
        history_sharing_off: `${CONTACTS}: o compartilhamento do histórico estava desativado no app quando o número foi conectado.${CONTACTS_KEPT}`,
        not_permitted: `${CONTACTS}: a Meta recusou a importação para este número.${CONTACTS_KEPT}`,
      },
      history: {
        already_synced: `${HISTORY}: a Meta permite essa importação só uma vez por número, e ela já foi usada. Para repetir a importação, fale com o suporte do Eccos.${HISTORY_KEPT}`,
        history_sharing_off: `${HISTORY}: o compartilhamento do histórico estava desativado no app quando o número foi conectado.${HISTORY_KEPT}`,
        not_permitted: `${HISTORY}: a Meta recusou a importação para este número.${HISTORY_KEPT}`,
      },
    },
    someNotImported: "Alguns dados do app WhatsApp Business não foram importados. Fale com o suporte do Eccos.",
    recheckFailed: "Não foi possível conectar este número. Veja \"A conexão falhou\" acima.",
    recheckDisconnected: "A Meta ainda indica este número como desconectado. Abra o app WhatsApp Business ou reconecte o número.",
    recheckPending: "A Meta ainda não confirmou a inscrição. O Eccos vai continuar tentando.",
    expired: (hasNumber: boolean) =>
      `${not(hasNumber)}: o prazo de 24 horas para importar seu histórico de conversas do app WhatsApp Business acabou. O app continua funcionando no seu celular. Fale com o suporte do Eccos.`,
    unconfirmed: (hasNumber: boolean, syncs: UnconfirmedSyncs) =>
      `${notYet(hasNumber)}: o Eccos pediu à Meta para importar ${SYNC_NAMES[syncs]} do seu app WhatsApp Business e não conseguiu confirmar que a Meta começou. A Meta permite essa importação só uma vez, então o Eccos não vai pedir de novo por conta própria. O app continua funcionando no seu celular. Fale com o suporte do Eccos para concluir a conexão, e não conecte o número de novo, nem aqui nem em outro espaço de trabalho.`,
    importStarted: (hasNumber: boolean) =>
      `${not(hasNumber)}: o Eccos começou a importar os dados do seu app WhatsApp Business e não conseguiu terminar. O app continua funcionando no seu celular. Fale com o suporte do Eccos.`,
    setupUnfinished: (hasNumber: boolean) =>
      `${notYet(hasNumber)}: o Eccos não conseguiu concluir a configuração. Conecte de novo; se ainda falhar, fale com o suporte do Eccos.`,
    disconnectReasons: {
      account_deleted: "A Meta informa que esta conta do WhatsApp Business foi excluída.",
      partner_removed: "O Eccos foi removido como parceiro desta conta do WhatsApp Business na Meta.",
      app_uninstalled: "O acesso do app do Eccos a esta conta do WhatsApp Business foi removido na Meta.",
      account_disabled: "A Meta desativou esta conta do WhatsApp Business.",
      not_found: "A Meta não encontra mais esta conta do WhatsApp Business, ou não deixa mais o Eccos vê-la.",
      token_invalid: "A Meta não aceita mais o acesso que esta conta deu ao Eccos.",
      no_permission: "O Eccos não tem mais permissão para usar esta conta do WhatsApp Business.",
      coexistence_lapsed: "Este número saiu da API do WhatsApp Cloud, provavelmente porque o app WhatsApp Business ficou dias sem ser aberto. Abra o app WhatsApp Business ou reconecte-o.",
    },
    disconnectUnknown: "A Meta deixou de permitir que o Eccos use esta conta.",
    disconnectedWaysOut:
      "O Eccos não pode mais enviar por ela; as mensagens que a Meta ainda entregar continuam chegando. Verifique de novo se achar que é um erro, reconecte se a conta ainda existir na Meta, ou remova-a deste espaço de trabalho.",
  },

  remove: {
    title: (label: string) => `Remover ${label} deste espaço de trabalho?`,
    wholeAccount: (count: number) => `Isso remove a conta do WhatsApp Business inteira, com os ${count} números dela.`,
    consequences: (relay: boolean) => [
      "O Eccos deixa de receber e enviar mensagens por ela, incluindo envios agendados e transmissões.",
      relay
        ? "O que o Eccos guarda desta conta é excluído na hora, sem esperar 30 dias, incluindo os eventos ainda não reenviados. Isso não volta nem se você conectar a conta de novo."
        : "Conversas e mídias ficam guardadas por 30 dias, ou menos se o prazo do seu histórico vencer antes, e depois são excluídas. Elas só voltam se este espaço de trabalho conectar a mesma conta de novo dentro desses 30 dias.",
      "O número não é excluído na Meta: ele continua na sua conta do WhatsApp Business.",
      "Para usá-lo com o Eccos de novo, conecte-o com Adicionar número.",
    ],
    provisioning: "O Eccos está configurando este número agora. Tente de novo em um minuto.",
    retry: "Não foi possível remover o número. Tente de novo.",
    cancel: "Cancelar",
    removing: "Removendo…",
    confirm: "Remover número",
  },

  link: {
    open: "Link para outra pessoa",
    title: "Link de conexão para outra pessoa",
    description:
      "Envie este link para quem está com o celular. A pessoa conecta o número do próprio computador, sem conta no Eccos. Vale por 7 dias, para uma conexão.",
    sentAlready: "Este link já foi enviado. Crie um novo para ver o endereço de novo; o antigo para de funcionar.",
    makeNew: "Crie um link novo para conectar outro número.",
    status: "Status",
    loading: "Carregando…",
    copy: "Copiar link",
    copyLabels: { copy: "Copiar", copied: "Copiado", failed: "Não foi possível copiar" },
    newLink: "Novo link",
    replaces: "Um link novo substitui este, que para de funcionar.",
    stepUp: {
      ownTitle: "Conectando seu próprio número?",
      ownBody: {
        "reauth-required":
          "Você não precisa de um código de verificação para isso. Conecte aqui ou copie o endereço desta página para abri-la em outro dispositivo.",
      },
      connectHere: "Conectar aqui",
      copyPage: "Copiar endereço da página",
      otherBody: {
        "reauth-required":
          "Um link de conexão permite que qualquer pessoa com ele adicione um número a este espaço de trabalho sem entrar na conta, então criar um precisa do seu código de verificação de novo.",
      },
      proceed: {
        "reauth-required": "Confirmar com código",
      },
    },
    states: {
      pending: "Ainda não aberto",
      opened: "Aberto, não concluído",
      connected: (phone: string | null) => (phone ? `Conectado ${phone}` : "Conectado"),
      unconfirmed: "Usado, mas o resultado não foi confirmado. Confira em Números.",
      expired: "Expirado",
    },
  },

  held: {
    title: "Enquanto estava pausado",
    stored: (count: number) =>
      plural("pt", count, {
        one: `${count} evento guardado que sua ferramenta ainda não viu`,
        other: `${count} eventos guardados que sua ferramenta ainda não viu`,
      }),
    lateReplies: "Se sua ferramenta responde aos clientes sozinha, eles podem receber respostas atrasadas.",
    replay: (count: number) =>
      plural("pt", count, { one: `Reenviar ${count} evento guardado`, other: `Reenviar ${count} eventos guardados` }),
    askAnAdmin: "Peça a um proprietário ou admin deste espaço de trabalho que os reenvie.",
    stillPaused: "O espaço de trabalho ainda está pausado, então nada foi enviado.",
    failed: "O reenvio não deu certo. Tente de novo.",
  },
};
