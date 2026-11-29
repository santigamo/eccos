import { plural } from "../../i18n/format";
import type { MembersCopy } from "./en";

export const es: MembersCopy = {
  page: {
    title: "Miembros",
    kicker: "Espacio de trabajo",
    invite: "Invitar miembro",
    pending: "Invitaciones pendientes",
  },

  roles: { owner: "Propietario", admin: "Admin", operator: "Operador", viewer: "Lector" },
  roleLines: {
    admin: "Gestiona números, claves de API, facturación y miembros.",
    operator: "Lee y responde a las conversaciones.",
    viewer: "Solo lee.",
  },
  roleSentence: (who: string, role: string) => `${who} es ${role}.`,
  current: "Actual",
  you: "Tú",
  noValue: "—",

  members: {
    member: "Miembro",
    role: "Rol",
    joined: "Se unió",
    actions: "Acciones",
    actionsFor: (who: string) => `Acciones de ${who}`,
    changeRole: "Cambiar rol",
    remove: "Quitar",
  },

  invitations: {
    empty: "No hay invitaciones pendientes",
    emptyBody: (days: number) =>
      `Una invitación envía por correo un enlace para unirse a este espacio de trabajo con el rol que elijas. ${plural("es", days, { one: `Caduca al cabo de ${days} día`, other: `Caduca a los ${days} días` })} y sirve para quien inicie sesión con esa dirección.`,
    email: "Correo",
    role: "Rol",
    invitedBy: "Invitado por",
    expires: "Caduca",
    actions: "Acciones",
    actionsFor: (email: string) => `Acciones de la invitación a ${email}`,
    resend: "Reenviar",
    cancel: "Cancelar invitación",
  },

  expiry: {
    expired: "Caducada",
    inDays: (days: number) => `en ${plural("es", days, { one: `${days} día`, other: `${days} días` })}`,
    inHours: (hours: number) => `en ${hours} h`,
    inMinutes: (minutes: number) => `en ${minutes} min`,
  },

  invite: {
    title: "Invitar miembro",
    description: (days: number) =>
      `Recibirá un correo con un enlace para unirse a este espacio de trabajo. ${plural("es", days, { one: `Caduca al cabo de ${days} día`, other: `Caduca a los ${days} días` })}.`,
    email: "Correo",
    emailPlaceholder: "nombre@empresa.com",
    emailProblem: "Escribe una dirección de correo completa, como nombre@empresa.com.",
    role: "Rol",
    send: "Enviar invitación",
    sending: "Enviando…",
  },

  changeRole: {
    title: "Cambiar rol",
    newRole: "Nuevo rol",
    save: "Cambiar rol",
    saving: "Guardando…",
    cancel: "Cancelar",
    fromAdmin: "Deja de gestionar números, claves de API, facturación y miembros, y el enlace de conexión que creó deja de funcionar.",
    toAdmin: "Gestionará números, claves de API, facturación y miembros.",
  },

  remove: {
    title: (who: string) => `¿Quitar a ${who}?`,
    lines: {
      access: "Su acceso termina en su próxima petición.",
      keys: "Las claves de API que creó siguen funcionando. Revócalas en Claves de API si deben dejar de hacerlo.",
      invitations: "Las invitaciones que envió y siguen pendientes se cancelan.",
      link: "El enlace de conexión que creó deja de funcionar.",
    },
    confirm: "Quitar miembro",
    removing: "Quitando…",
    cancel: "Cancelar",
  },

  errors: {
    retry: "No se pudieron actualizar los miembros del espacio de trabajo ahora mismo. Inténtalo de nuevo.",
    signedOut: "Tu sesión ha caducado. Inicia sesión de nuevo para gestionar miembros.",
    askToManage: "Pide a un propietario o admin de este espacio de trabajo que gestione los miembros.",
    memberGone: "Esta persona ya no es miembro de este espacio de trabajo. Recarga para ver la lista actual.",
    invitationGone: "Esta invitación ya no está pendiente. Recarga para ver la lista actual.",
    ownerProtected: "Solo un propietario puede cambiar o quitar a otro propietario.",
    lastOwner: "Un espacio de trabajo conserva a su propietario, que no se puede quitar ni degradar. Para transferir la propiedad, contacta con soporte.",
    roleNotOffered: "El rol de esta invitación ya no se puede conceder. Cancélala e invita de nuevo.",
    rateLimited: "Has enviado muchas invitaciones en la última hora. Inténtalo más tarde.",
    alreadyMember: "Esta persona ya es miembro de este espacio de trabajo.",
    alreadyInvited: "Esta dirección ya tiene una invitación pendiente. Reenvíala desde la lista de abajo.",
    invitationLimit: "Este espacio de trabajo tiene demasiadas invitaciones pendientes. Cancela alguna primero.",
    membershipLimit: "Este espacio de trabajo no admite más miembros.",
  },
};
