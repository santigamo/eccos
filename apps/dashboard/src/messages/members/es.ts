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
      `Una invitación envía por correo un enlace para unirse a este espacio de trabajo con el rol que elijas. Funciona durante ${plural("es", days, { one: `${days} día`, other: `${days} días` })}, para quien inicie sesión con esa dirección.`,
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
      `Recibirá un correo con un enlace para unirse a este espacio de trabajo. Funciona durante ${plural("es", days, { one: `${days} día`, other: `${days} días` })}.`,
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

  accept: {
    documentTitle: "Aceptar invitación · Eccos",
    title: "Aceptar invitación",
    kicker: "Invitaciones",
    fallbackName: "el espacio de trabajo",
    joinedTitle: (name: string) => `Ya te uniste a ${name}`,
    joinTitle: (name: string) => `Únete a ${name}`,
    joinedBody: "Tu invitación fue aceptada. Abre el espacio de trabajo para continuar.",
    joinBody: "Al aceptar, te añadimos a este espacio de trabajo existente y a sus recursos. No se crea ningún espacio nuevo.",
    retryTitle: "No se pudo cargar esta invitación",
    retryBody: "No se comprobó la invitación. Inténtalo de nuevo en un momento.",
    unavailableTitle: "No se puede abrir esta invitación",
    missingTitle: "Este enlace no trae ninguna invitación",
    openLink: "Abre el enlace del correo de la invitación, con la sesión iniciada en la dirección a la que se envió.",
    open: "Abrir espacio de trabajo",
    opening: "Abriendo…",
    accept: "Aceptar invitación",
    accepting: "Aceptando…",
    tryAgain: "Reintentar",
    signedInAs: "Sesión iniciada como",
    signOut: "Cerrar sesión",
    signingOut: "Cerrando sesión…",
    createInstead: "Crear un espacio de trabajo en su lugar",
    errors: {
      retry: "Algo salió mal con esta invitación. Inténtalo de nuevo.",
      badLink: "Este enlace está incompleto. Ábrelo de nuevo desde el correo de tu invitación.",
      unavailable:
        "Esta invitación no está disponible para la cuenta con la que has iniciado sesión. Puede que haya caducado o que se enviara a otra dirección de correo.",
      noLongerValid: "Esta invitación ya no es válida. Pide una nueva.",
      unverified: "Verifica tu dirección de correo y vuelve a abrir el enlace de la invitación.",
      membershipLimit: "Este espacio de trabajo no admite más miembros por ahora. Díselo a quien te invitó.",
      signedOut: "Tu sesión ha caducado. Inicia sesión de nuevo para aceptar la invitación.",
      signOutRetry: "No se pudo cerrar la sesión ahora mismo. Inténtalo de nuevo.",
    },
  },
};
