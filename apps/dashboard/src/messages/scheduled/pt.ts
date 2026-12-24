import { formatNumber, plural } from "../../i18n/format";
import type { ScheduledCopy } from "./en";

const n = (value: number) => formatNumber("pt", value);

export const pt: ScheduledCopy = {
  locale: "pt",
  title: "Envios agendados",
  kicker: "Envios",
  guide: "Guia de envios agendados",

  states: {
    pending: "pendente",
    sending: "enviando",
    sent: "enviado",
    failed: "falhou",
    unknown: "desconhecido",
    cancelled: "cancelado",
    held: "retido",
  },
  tabsAria: "envios agendados por estado",
  intro:
    "Um modelo para uma pessoa em um horário definido, sob uma chave do seu sistema. Um envio pendente sai no horário, ou expira.",
  pausedNote: (pending: number) =>
    `Os envios estão em pausa neste espaço de trabalho. ${plural("pt", pending, { one: "O envio pendente aguarda", other: `Os ${n(pending)} envios pendentes aguardam` })}, e os que não tiverem saído até a expiração não são enviados.`,
  schedule: "Agendar um envio",
  scheduledFor: (when: string) => `Agendado para ${when}`,
  soonest: "Mais próximos",
  showPending: "Ver pendentes",

  columns: {
    sendAt: "Envio",
    key: "Chave",
    to: "Para",
    template: "Modelo",
    attempts: "Tentativas",
    outcome: "Resultado",
    phone: "Telefone",
    actions: "Ações",
  },
  cancel: "Cancelar",
  keyTitle: (created: string, updated: string) => `criado ${created} · atualizado ${updated}`,
  expired: "expirado",
  unknownOutcome: "resultado desconhecido",
  expires: (clock: string) => `expira às ${clock}`,
  expiresOn: (day: string, clock: string) => `expira ${day}, ${clock}`,

  empty: {
    pending: { label: "NADA PENDENTE", description: "Nenhum envio aguarda para sair. Os que terminaram estão nas outras abas." },
    sending: { label: "NADA SENDO ENVIADO", description: "Nenhum envio está saindo agora." },
    sent: { label: "NADA ENVIADO AINDA", description: "Os envios que saíram aparecem aqui." },
    failed: { label: "SEM ENVIOS COM FALHA", description: "Nenhum envio agendado foi recusado pela Meta nem expirou." },
    unknown: { label: "SEM RESULTADOS DESCONHECIDOS", description: "Todos os envios tentados receberam uma resposta da Meta." },
    cancelled: { label: "NENHUM CANCELADO", description: "Nenhum envio agendado foi cancelado." },
    noMatches: { label: "SEM RESULTADOS", description: "Não restam envios agendados nesta página.", back: "← voltar à primeira página" },
  },

  firstRun: {
    label: "Ainda não há envios agendados",
    title: "Envie um modelo no horário que você escolher",
    lede: "Um modelo aprovado para uma pessoa em um horário definido: um lembrete de consulta, um aviso de renovação, um acompanhamento. O seu sistema de agendamento agenda, move e cancela; o Eccos envia no horário.",
    hint: "Sem sistema de agendamento? Agende um à mão: um modelo, uma pessoa, um horário.",
    doorSentence: "Uma requisição por lembrete, sob o seu próprio id.",
    schedule: "agendar",
    move: "mover",
    cancel: "cancelar",
    fullRequest: "A requisição completa · agendar um envio",
    footnote: "Cada envio é agendado um a um, com até 90 dias de antecedência. Nada se repete sozinho.",
  },

  example: {
    bookedTitle: "Uma consulta é marcada",
    bookedNote: "O seu sistema agenda o lembrete com o id da consulta.",
    bookedDay: "sex 20 nov, 09:00",
    movedTitle: "A consulta muda de horário",
    movedNote: "Mesmo id, novo horário. Se você cancelar, nada é enviado.",
    movedDay: "sáb 21 nov, 11:30",
    was: "era",
    sentTitle: "Ana recebe no horário",
    sentNote: "No horário ou nunca: um envio que não consegue sair dentro da hora seguinte não é enviado.",
    business: "Sua empresa",
    body: "Olá {{1}}, lembramos da sua consulta de hoje às {{2}}.",
    values: { 1: "Ana", 2: "13:30" },
  },

  cancelDialog: {
    title: "Cancelar este envio agendado?",
    keep: "Manter",
    confirm: "Cancelar envio",
    busy: "Cancelando…",
    copy: (to: string, day: string, clock: string, zone: string) =>
      `Não será enviado para ${to} em ${day} às ${clock} ${zone}. Pode ser agendado de novo com a mesma chave.`,
    tooLate: "Tarde demais para cancelar",
    alreadyEnded: (phrase: string) => `Já terminou: ${phrase}.`,
    ended: {
      sending: "está sendo enviado",
      sent: "foi enviado",
      expired: "expirou",
      failed: "falhou",
      unknown: "tem um resultado desconhecido",
      pending: "pendente",
      cancelled: "cancelado",
    },
  },

  sheet: {
    title: "Agendar um envio",
    description: "Um modelo aprovado, para uma pessoa, no horário que você escolher.",
    emptyTemplates: "Só um modelo aprovado pode ser agendado. Os modelos aprovados aparecem aqui.",
    changeTemplate: "Trocar de modelo",
    submit: "Agendar",
    submitFor: (when: string) => `Agendar para ${when}`,
    notScheduled: "Não agendado",
    fileTooEarly: (days: number) =>
      `A Meta guarda por ${days} dias os arquivos carregados e este envio pode sair depois disso. Escolha uma data anterior, ou remova o arquivo e cole um link público.`,
    couldNotComplete: "O console não conseguiu concluir a requisição. Confira a lista antes de tentar de novo.",
  },

  when: {
    heading: "Quando",
    day: "Dia",
    time: "Hora",
    ifDelayed: "Se atrasar",
    notSentAfter: (label: string) => `Não enviar após ${label}`,
    delays: ["15 minutos", "1 hora", "3 horas", "1 dia", "7 dias"],
    change: "Alterar",
    delayNote: "Se o Eccos não conseguir enviar até lá, ele não é enviado.",
    key: "Chave",
    keyTitle: "De 1 a 128 letras, dígitos e . _ : -",
    keyNote:
      "Identifica este envio na lista. Não use um nome nem um número de telefone: a chave aparece em endereços e em linhas de auditoria.",
    zoneName: (city: string) => `Horário de ${city}`,
    dstSkipped: (time: string, date: string, zone: string, resolved: string) =>
      `${time} não existe em ${date} em ${zone}; será enviado às ${resolved}.`,
    dstTwice: (time: string, date: string, zone: string, zoneName: string) =>
      `${time} acontece duas vezes em ${date} em ${zone}; será enviado na primeira, às ${time} ${zoneName}.`,
  },

  problems: {
    pickWhen: "Escolha um dia e uma hora.",
    past: "Escolha um horário no futuro. Para enviar agora, use Enviar teste no modelo.",
    tooFar: (until: string) => `Um envio pode ser agendado com até 90 dias de antecedência (até ${until}).`,
    countryCode: "Inclua o código do país, começando com +.",
  },

  failure: {
    keyExists: (existing: { status: string; when: string } | null) =>
      `Já existe um envio com esta chave${existing ? ` (${existing.status} para ${existing.when})` : ""}. Escolha outra chave.`,
    invalidTime: "Esse horário não pode ser agendado.",
    invalidRequest: "O Eccos recusou esta requisição.",
    accountSuspended: "O Eccos suspendeu este espaço de trabalho, então nada pode ser agendado.",
    wabaSuspended: "O Eccos suspendeu esta conta do WhatsApp Business, então nada pode ser agendado a partir dela.",
    bulkPaused: (reason: string | null) =>
      reason === "meta_368"
        ? "A Meta bloqueou temporariamente esta conta por violar as políticas dela, então os envios agendados estão pausados até o suporte do Eccos liberar. Nada foi agendado."
        : "A Meta classifica um dos números desta conta com qualidade baixa, então os envios agendados estão pausados até ela se recuperar. Nada foi agendado.",
    relayOnly: "Este espaço de trabalho não guarda o conteúdo das mensagens, então nada pode ser agendado.",
    subscriptionRequired: "Os envios estão em pausa neste espaço de trabalho, então nada pode ser agendado.",
    noPhone: "Este número não está mais conectado à conta.",
    tooManyPending: "Esta conta já tem 50.000 envios pendentes, que é o limite.",
    templateNotApproved: (template: string, status: string | null) =>
      `${template} não está mais aprovado: a Meta agora o mostra como ${status ?? "não aprovado"}. Nada foi agendado.`,
    templateNotFound: (template: string) => `A Meta não lista mais ${template}. Nada foi agendado.`,
    templatesUnreachable: "O Eccos não conseguiu verificar o modelo na Meta. Nada foi agendado. Tente de novo.",
  },
};
