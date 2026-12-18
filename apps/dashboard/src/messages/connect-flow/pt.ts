import type { SignupErrorCode, SignupErrorCopy } from "../../lib/connect-result";
import type { ConnectCopy } from "./en";

const signupErrors: Record<SignupErrorCode, SignupErrorCopy> = {
  "3441067": { title: "Outro portfólio empresarial tem este número", body: "Peça ao seu provedor de WhatsApp anterior que o libere e comece de novo." },
  "3441069": { title: "Este número está no app comum do WhatsApp", body: "Passe-o para o app WhatsApp Business ou use outro número." },
  "3441070": { title: "Este número já está em uso no WhatsApp", body: "Comece de novo com a opção do app Business ou use outro número." },
  "3441072": { title: "Este número está no app WhatsApp Business", body: "Comece de novo com a opção do app Business ou use outro número." },
  "3441090": { title: "Outra conta do seu portfólio tem este número", body: "Remova-o dessa conta no Gerenciador do WhatsApp e comece de novo." },
  "3441071": { title: "Sua conta do Facebook precisa da autenticação de dois fatores", body: "Ative-a nas configurações de segurança do Facebook e comece de novo." },
  "3441075": { title: "A verificação em duas etapas está ativada neste número", body: "Desative o PIN do WhatsApp do número e comece de novo." },
  "2655145": { title: "A Meta restringiu sua conta do Facebook", body: "Veja isso na Central de Suporte para Empresas da Meta ou peça a um colega para conectar o número." },
  "2655123": { title: "Uma Página do Facebook está vinculada a este número", body: "Desvincule a Página do número ou use outro número." },
  "2655082": { title: "Uma Página do Facebook está vinculada a este número", body: "Desvincule a Página do número ou use outro número." },
  "3441093": { title: "Este número ainda está sendo desconectado", body: "Tente de novo mais tarde, porque isso pode levar mais de um dia." },
  "2494064": { title: "Este número está registrado em outro lugar no WhatsApp", body: "Remova-o do outro app ou provedor, ou use outro número." },
};

/** The connect flow, in Brazilian Portuguese. */
export const pt: ConnectCopy = {
  lang: "pt",
  languageLabel: "Idioma",
  steps: ["Começar", "Meta", "Configurar", "Testar"],
  progress: (step: number, total: number) => `Etapa ${step} de ${total}`,
  back: "Voltar",
  /** What a screen reader hears for a live step's state, which is only drawn. */
  stepper: { done: "Concluído: ", now: "Agora: ", next: "Depois: " },
  copyLabels: { copy: "Copiar", copied: "Copiado", failed: "Não foi possível copiar" },
  founder: { stuck: "Travou?", write: "Escreva para o Santi" },

  start: {
    title: "Conecte seu WhatsApp",
    line: "Cinco minutos, e seu número continua sendo seu.",
    needs: [{ label: "Seu Facebook" }, { label: "Seu celular em mãos" }],
    where: { label: "Onde está seu número?" },
    businessApp: { label: "No WhatsApp Business", line: "O app continua funcionando." },
    newNumber: {
      label: "É um número novo",
      line: "A Meta envia um código por SMS.",
      warn: "Se ele estiver no WhatsApp, o app para de funcionar.",
    },
    regular: { action: "Tenho o WhatsApp comum" },
    open: { action: "Abrir a Meta" },
    ready: { line: "Pronto. Clique de novo para abrir a Meta." },
    computer: { label: "Melhor em um computador", action: "Copiar link" },
    check: {
      label: "Antes de abrir a Meta",
      line: "A Meta mostra um problema por tentativa. Confira os cinco antes.",
      answers: { yes: "Sim", no: "Não", unsure: "Não sei" },
      how: { action: "Como eu confiro?" },
      release: { action: "Pedir a liberação" },
      items: {
        admin: {
          line: "Meu Facebook é admin do portfólio empresarial",
          detail: "Em Configurações do negócio, em Pessoas, seu acesso precisa ser “Acesso total”. Ainda não tem portfólio? A Meta deixa você criar um.",
        },
        app: { line: "O WhatsApp Business está atualizado", detail: "Atualize pela App Store ou pelo Google Play." },
        "meta-ai": { line: "O Meta Business Agent está desativado no app" },
        page: { line: "O número não está vinculado a uma Página do Facebook" },
        provider: {
          line: "O número não está com outro provedor",
          detail: "Ele já foi conectado a um chatbot, um CRM, uma agência ou outro provedor da API do WhatsApp? Então provavelmente ainda está lá.",
        },
      },
    },
  },

  /** Shown before Meta opens when the workspace cannot add a number; reconnecting one it has stays open. */
  subscription: {
    title: "Números novos precisam de uma assinatura",
    line: "Um número já neste espaço de trabalho pode ser reconectado.",
  },

  live: {
    kicker: { label: "Ao vivo" },
    title: "Continue na janela da Meta",
    line: "Esta página se atualiza sozinha.",
    screens: {
      login: { label: "Entre com o Facebook" },
      business: { label: "Escolha sua empresa" },
      qr: { label: "Escaneie o QR" },
      chats: { label: "Escolha suas conversas" },
      number: { label: "Digite seu número" },
      code: { label: "Digite o código" },
    },
    tips: {
      qr: { label: "Não escaneia?", path: ["Usar um código de acesso"] },
      greyed: { label: "Número em cinza?", path: ["Adicionar um novo número"] },
    },
    slow: { line: "Não vê a janela? Olhe atrás desta." },
    cancel: { action: "Cancelar" },
    reopen: { action: "Reabrir a Meta" },
  },

  connected: {
    title: "Seu número está conectado",
    yourNumber: { label: "Seu número" },
    continue: { action: "Continuar" },
    suspect: { line: "A Meta recusou importar o histórico. Envie um teste antes de usá-lo." },
    selfTest: {
      title: "Me mande um WhatsApp de teste",
      line: "Chega ao seu celular pessoal e prova que seu número funciona.",
      phone: { label: "Seu celular pessoal", sample: "+55 11 91234 5678" },
      send: { action: "Enviar o teste" },
      sending: { label: "Enviando" },
      sent: { line: "Enviado. Esperando chegar ao seu celular." },
      stalled: { line: "A Meta ainda não confirmou. Confira o número e envie de novo." },
      delivered: { line: "Entregue. Seu número funciona." },
      invalid: { line: "Escreva com o código do país, começando com +." },
      business: { line: "Esse é o número que você conectou. Use seu celular pessoal." },
      noSample: { line: "A Meta não criou a mensagem de exemplo. Continue para outro teste." },
      failed: { line: "Não conseguimos enviar o teste. Tente de novo em instantes." },
      undelivered: (reason: string | null) => `A Meta não entregou${reason ? `: ${reason}` : ""}. Confira o número e tente de novo.`,
    },
  },

  stuck: {
    title: "Onde você travou?",
    line: "Nada mudou no seu número.",
    tiles: {
      login: { label: "Entrar no Facebook" },
      qr: { label: "O código QR" },
      refused: { label: "A Meta recusou meu número" },
    },
    reopen: { action: "Reabrir a Meta" },
    otherNumber: { action: "Usar outro número" },
    other: { action: "Outra coisa" },
    stillOpen: { line: "Ainda está na janela da Meta ou já terminou?", action: "Ver o que fazer" },
  },

  lost: {
    title: "O Eccos perdeu a janela da Meta",
    line: "Ela pode continuar aberta. Se estiver, você pode terminar lá.",
    label: "Você terminou na Meta?",
    finished: { action: "Sim, terminei" },
    reopen: { action: "Não, reabrir a Meta" },
    told: {
      title: "Seu número ainda não está conectado",
      line: "O que você fez na Meta não chegou ao Eccos.",
      detail: "Tente repetir a conexão em outro navegador.",
      copy: { action: "Copiar endereço" },
      back: { action: "Voltar, não terminei" },
      again: "Se acontecer de novo,",
      write: { action: "escreva para nós" },
    },
  },

  said: {
    title: "O que a Meta disse?",
    line: "Toque no que você viu.",
    tiles: {
      "meta-ai": { label: "Meta Business Agent" },
      page: { label: "Página do Facebook" },
      provider: { label: "Outro portfólio empresarial" },
      unverified: { label: "Número em cinza / Não qualificado" },
    },
  },

  fix: {
    done: { action: "Pronto, abrir a Meta" },
    reopen: { action: "Reabrir a Meta" },
    otherNumber: { action: "Usar outro número" },
    seeAlso: { label: "Veja também:" },
    stepByStep: { label: "Ver passo a passo" },
    platforms: { android: "Android", iphone: "iPhone" },
    places: {
      app: { label: "No app WhatsApp Business" },
      computer: { label: "No computador" },
      meta: { label: "Na janela da Meta" },
    },
    openSettings: { action: "Abrir Configurações do negócio" },
    openFacebook: { action: "Abrir facebook.com" },
    copyRelease: { action: "Copiar uma mensagem" },
    release:
      "Olá. Estamos levando nosso número de WhatsApp para outro provedor. Vocês podem liberá-lo da sua conta do WhatsApp Business para que possamos conectá-lo lá? A Meta informa que ele ainda está no seu portfólio empresarial (erro 3441067). Muito obrigado.",
    failTitle: "A conexão não terminou",
    workspaceTitle: "Este número está no seu outro espaço",
  },

  cards: {
    "meta-ai": {
      title: "Desconecte a IA da Meta",
      line: "Suas conversas e o app continuam.",
      where: "app",
      path: ["Ferramentas", "Meta Business Agent", "Configurações de resposta", "Desconectar IA"],
      iphone: ["Ferramentas", "Meta Business Agent", "Configurações de resposta", "Apagar seu agente de IA"],
      detail: "Fica em Ferramentas, não em Configurações. Confirme com “Desconectar e apagar a IA”. Guia da Meta: faq.whatsapp.com/1326310392254030.",
    },
    page: {
      title: "Desvincule a Página do Facebook",
      line: "O botão do WhatsApp da Página vai parar de funcionar.",
      where: "app",
      path: ["Configurações", "Ferramentas comerciais", "Facebook e Instagram", "Remover a conta do WhatsApp"],
      detail: "Se o erro da Meta mostrar um link para desvincular, use-o. Quer o WhatsApp na Página mesmo assim? Vincule outro número ou adicione um link wa.me.",
    },
    provider: {
      title: "Outro provedor tem seu número",
      line: "Peça que o liberem; leva um ou dois dias.",
    },
    unverified: {
      title: "Desvincule a cópia não verificada",
      line: "Depois digite seu número à mão na Meta.",
      where: "computer",
      // Meta shows this tab in English in every language (checked in its UI, 2026-11-30).
      path: ["Contas do WhatsApp", "Sua conta de teste", "Linked WhatsApp accounts", "Desvincular"],
      detail: "Há uma cópia inacabada em outra conta do WhatsApp da sua empresa, muitas vezes um app de teste. Depois, quando a Meta listar os números, escolha “Adicionar um novo número”.",
    },
    qr: {
      title: "Use um código em vez do QR",
      line: "Deixe o WhatsApp Business aberto no celular.",
      where: "meta",
      path: ["Usar um código de acesso"],
      detail: "O número está no celular em que você lê isto? Use um computador. A Meta disse que falta atividade no número? Use o app por cerca de uma semana antes.",
    },
    login: {
      title: "Entre no Facebook primeiro",
      line: "Depois volte e abra a Meta de novo.",
    },
    pin: {
      title: "Meta pede o PIN de seis dígitos",
      line: "É a verificação em duas etapas, não o código SMS.",
      where: "app",
      path: ["Configurações", "Conta", "Verificação em duas etapas", "Desativar"],
      detail: "Outro serviço ativou? Peça que desative ou que passe o PIN para você.",
    },
    "regular-app": {
      title: "Passe primeiro para o WhatsApp Business",
      line: "Suas conversas vêm junto.",
      detail: "Instale o WhatsApp Business, entre com o mesmo número e traga suas conversas. A Meta costuma pedir cerca de uma semana de uso normal antes de conectar.",
    },
    "portfolio-limit": {
      title: "Escolha o portfólio empresarial que já tem",
      line: "A Meta não deixa você criar outro.",
      where: "meta",
      detail: "A Meta limita quantos portfólios uma pessoa pode criar. Quando a Meta pedir o portfólio empresarial, escolha um que já existe. Nenhum serve? Exclua um sem uso em Configurações do negócio; a exclusão leva 24 horas para ser definitiva.",
    },
    popup: {
      title: "Seu navegador bloqueou a Meta",
      line: "Permita pop-ups deste site, uma vez.",
      path: ["Ícone de pop-up bloqueado", "Sempre permitir", "Concluído"],
      detail: "Nenhum ícone à direita da barra de endereço? Abra o cadeado à esquerda, depois Configurações do site, e defina Pop-ups e redirecionamentos como Permitir.",
    },
  },

  signupErrors,
  unknownSignupError: { title: "A Meta não conectou o número", line: "Abra a Meta de novo ou escreva para nós." },

  write: {
    title: "Escreva para mim, a gente resolve",
    line: "Sou o Santi e leio cada mensagem pessoalmente.",
    field: { label: "O que aconteceu?" },
    technical: { label: "O Santi também vê:" },
    send: { action: "Enviar para o Santi" },
  },
};
