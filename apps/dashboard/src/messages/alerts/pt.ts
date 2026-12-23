import type { AlertsCopy } from "./en";

export const pt: AlertsCopy = {
  yourNumber: "seu número",
  send_blocked: {
    title: (phone: string) => `A Meta está recusando as mensagens de ${phone}`,
    action: "Como resolver",
  },
  access_denied: {
    title: (phone: string) => `A Meta nega o acesso a ${phone}`,
    line: "Os envios falham com #131005 (Access denied) e não parece a restrição de 24 horas do app WhatsApp Business. Muitas vezes a forma de pagamento da conta ainda está ligada a um provedor anterior.",
    action: "Ver mensagens com falha",
  },
  webhook_failing: {
    title: "Sua ferramenta não está recebendo as mensagens",
    line: (phone: string) =>
      `Sua URL de reenvio continua recusando o que o Eccos envia para ${phone}. As mensagens ficam guardadas e você pode reenviá-las quando ela responder.`,
    action: "Ver reenvios com falha",
  },
  waba_disconnected: {
    title: (phone: string) => `${phone} está desconectado`,
    line: "O Eccos não envia nem recebe mais por este número. Conecte-o de novo para continuar.",
    coexistenceLine:
      "Este número saiu da API do WhatsApp Cloud, provavelmente porque o app WhatsApp Business ficou dias sem ser aberto. Abra o app WhatsApp Business ou reconecte o número para continuar.",
    action: "Abrir Números",
  },
  connect_failed: {
    title: "A conexão do seu número falhou duas vezes",
    line: (code: string | null) =>
      `A Meta interrompeu as duas últimas tentativas${code ? ` (#${code})` : ""}. Tente de novo em Números: se a Meta mostrar o erro, o Eccos mostra como resolver.`,
    action: "Abrir Números",
  },
  label: "Alertas",
  dismiss: "Dispensar",
};
