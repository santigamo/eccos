import { plural } from "../../i18n/format";
import type { MembersCopy } from "./en";

export const pt: MembersCopy = {
  page: {
    title: "Membros",
    kicker: "Espaço de trabalho",
    invite: "Convidar membro",
    pending: "Convites pendentes",
  },

  roles: { owner: "Proprietário", admin: "Admin", operator: "Operador", viewer: "Leitor" },
  roleLines: {
    admin: "Gerencia números, chaves de API, cobrança e membros.",
    operator: "Lê e responde às conversas.",
    viewer: "Só lê.",
  },
  roleSentence: (who: string, role: string) => `${who} é ${role}.`,
  current: "Atual",
  you: "Você",
  noValue: "—",

  members: {
    member: "Membro",
    role: "Função",
    joined: "Entrou em",
    actions: "Ações",
    actionsFor: (who: string) => `Ações de ${who}`,
    changeRole: "Alterar função",
    remove: "Remover",
  },

  invitations: {
    empty: "Nenhum convite pendente",
    emptyBody: (days: number) =>
      `Um convite envia por e-mail um link para entrar neste espaço de trabalho com a função que você escolher. ${plural("pt", days, { one: `Expira em ${days} dia`, other: `Expira em ${days} dias` })} e vale para quem entrar com esse endereço.`,
    email: "E-mail",
    role: "Função",
    invitedBy: "Convidado por",
    expires: "Expira",
    actions: "Ações",
    actionsFor: (email: string) => `Ações do convite para ${email}`,
    resend: "Reenviar",
    cancel: "Cancelar convite",
  },

  expiry: {
    expired: "Expirado",
    inDays: (days: number) => `em ${plural("pt", days, { one: `${days} dia`, other: `${days} dias` })}`,
    inHours: (hours: number) => `em ${hours} h`,
    inMinutes: (minutes: number) => `em ${minutes} min`,
  },

  invite: {
    title: "Convidar membro",
    description: (days: number) =>
      `Ele recebe um e-mail com um link para entrar neste espaço de trabalho. ${plural("pt", days, { one: `Expira em ${days} dia`, other: `Expira em ${days} dias` })}.`,
    email: "E-mail",
    emailPlaceholder: "nome@empresa.com",
    emailProblem: "Digite um endereço de e-mail completo, como nome@empresa.com.",
    role: "Função",
    send: "Enviar convite",
    sending: "Enviando…",
  },

  changeRole: {
    title: "Alterar função",
    newRole: "Nova função",
    save: "Alterar função",
    saving: "Salvando…",
    cancel: "Cancelar",
    fromAdmin: "Deixa de gerenciar números, chaves de API, cobrança e membros, e o link de conexão que criou para de funcionar.",
    toAdmin: "Vai gerenciar números, chaves de API, cobrança e membros.",
  },

  remove: {
    title: (who: string) => `Remover ${who}?`,
    lines: {
      access: "O acesso termina na próxima requisição.",
      keys: "As chaves de API que criou continuam funcionando. Revogue-as em Chaves de API se devem parar.",
      invitations: "Os convites que enviou e ainda estão pendentes são cancelados.",
      link: "O link de conexão que criou para de funcionar.",
    },
    confirm: "Remover membro",
    removing: "Removendo…",
    cancel: "Cancelar",
  },

  errors: {
    retry: "Não foi possível atualizar os membros do espaço de trabalho agora. Tente de novo.",
    signedOut: "Sua sessão expirou. Entre de novo para gerenciar os membros.",
    askToManage: "Peça a um proprietário ou admin deste espaço de trabalho que gerencie os membros.",
    memberGone: "Esta pessoa não é mais membro deste espaço de trabalho. Recarregue para ver a lista atual.",
    invitationGone: "Este convite não está mais pendente. Recarregue para ver a lista atual.",
    ownerProtected: "Só um proprietário pode alterar ou remover outro proprietário.",
    lastOwner: "Um espaço de trabalho mantém seu proprietário, que não pode ser removido nem rebaixado. Para transferir a propriedade, fale com o suporte.",
    roleNotOffered: "A função deste convite não pode mais ser concedida. Cancele-o e convide de novo.",
    rateLimited: "Você enviou muitos convites na última hora. Tente de novo mais tarde.",
    alreadyMember: "Esta pessoa já é membro deste espaço de trabalho.",
    alreadyInvited: "Este endereço já tem um convite pendente. Reenvie-o pela lista abaixo.",
    invitationLimit: "Este espaço de trabalho tem convites pendentes demais. Cancele alguns antes.",
    membershipLimit: "Este espaço de trabalho não pode ter mais membros.",
  },
};
