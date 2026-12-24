import type { ContractCopy } from "./en";

export const es: ContractCopy = {
  notice: {
    before: "Al crear el espacio de trabajo aceptas el",
    link: "contrato de Eccos",
    after: "con su anexo de protección de datos, y confirmas que usas Eccos para una actividad empresarial o profesional y que puedes aceptarlo en su nombre.",
  },
  dialog: {
    title: (date: string) => `Nuevo contrato a partir del ${date}`,
    titleInForce: "Acepta el contrato para continuar",
    body: (workspace: string, date: string) =>
      `Como propietario, lo aceptas para todo el espacio de trabajo ${workspace}, con su anexo de protección de datos, y se aplica desde ese momento. Puedes cerrar este aviso y decidirlo más adelante, hasta el ${date}.`,
    bodyInForce: (workspace: string, date: string) =>
      `Para seguir usando Eccos desde el ${date}, un propietario tiene que aceptarlo, con su anexo de protección de datos, para el espacio de trabajo ${workspace}. Mientras tanto, tus mensajes, la API y el reenvío siguen funcionando.`,
    read: "Leer el contrato",
    accept: "Aceptar el contrato",
    accepting: "Aceptando…",
    retry: "Ahora mismo no se puede registrar la aceptación. Inténtalo de nuevo.",
    changed: "El contrato ha cambiado mientras esta página estaba abierta. Lee el actual y acéptalo.",
    exits: "Sin aceptarlo",
    exportHow: "Para exportar tus datos, crea una clave de API y sigue la",
    exportGuide: "guía de exportación",
    apiKeys: "Claves de API",
    billing: "Facturación",
    switchWorkspace: "Cambiar de espacio de trabajo",
  },
};
