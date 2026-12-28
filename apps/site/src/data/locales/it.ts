import { MARKET, PRICING, SITE, first, extra, mid, high, beyond, monthlyPrice } from "../facts";
import type { Copy, FaqGroup, FullLocaleContent } from "../types";

const eur = (n: number) => `${n} €`;
const verified = new Date(MARKET.verified).toLocaleDateString("it-IT", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const metaDoc =
  "https://developers.facebook.com/docs/whatsapp/embedded-signup/custom-flows/onboarding-business-app-users";
const price = PRICING.firstNumber;
const setupHours = PRICING.setupWindowHours;
const pauseDays = PRICING.unstartedPauseDays;
const usd = (n: number) => `${String(n).replace(".", ",")} $`;

const copy: Copy = {
  definition: `Eccos è un gateway WhatsApp open source (MIT) sull'API ufficiale di WhatsApp Business (la Cloud API di Meta): collega uno o cinquanta numeri, tuoi o dei tuoi clienti, inoltra ogni evento tra Meta e i tuoi sistemi e si paga per numero collegato, da ${first.monthly} € al mese, senza costi né ricarichi per messaggio.`,
  features: [
    "Sull'API Cloud ufficiale di Meta: nessuna automazione di WhatsApp Web, nessun rischio di blocco",
    "Coexistence: l'azienda continua a rispondere dal telefono mentre l'API invia e riceve sullo stesso numero",
    "Messaggi in entrata e stati di consegna normalizzati e inoltrati al tuo backend, firmati con HMAC e ritentati con backoff esponenziale",
    "Invio di messaggi, template e file multimediali tramite una superficie HTTP piccola e stabile",
    "Onboarding con Embedded Signup, perché ogni azienda colleghi il proprio numero",
    "Console per l'operatore con stato, registri di messaggi ed eventi e coda di inoltro",
    "Cancellazione per numero ai sensi dell'articolo 17 del GDPR",
    "Server MCP su https://mcp.eccos.chat/mcp: Claude, ChatGPT, Muse, Claude Code o Codex configurano e controllano il tuo WhatsApp al posto tuo, con il tuo accesso e senza superare il tuo ruolo",
    "Gira per intero su Cloudflare Workers + Durable Objects, o come gateway più piccolo per un solo numero in un singolo binario Bun o in Docker, senza database né code esterni",
    "Licenza MIT e self-hosted: la tua app Meta, il tuo token, la tua infrastruttura",
  ],
  isNot: [
    "Eccos non rivende messaggi: non li conta mai né applica ricarichi, e Meta fattura direttamente a ogni azienda i messaggi che addebita.",
    "Eccos non usa WhatsApp Web né alcun client ricavato con il reverse engineering, a differenza di Evolution API, WAHA o OpenWA. Chiama la Cloud API ufficiale di Meta.",
    "Eccos non è un costruttore di chatbot e non ha un editor visuale di flussi: è un gateway, e la logica della conversazione spetta alla tua applicazione.",
    "Eccos non è un CRM né un helpdesk. La console ha una casella in cui lo spazio di lavoro legge le sue conversazioni e risponde o reagisce, ma non ci sono ticket, assegnazioni né schede cliente: quella logica spetta alla tua applicazione.",
    "Eccos è un progetto indipendente, non affiliato, approvato né sponsorizzato da Meta Platforms.",
  ],
  faq: [
    {
      q: "Possono bannare il mio numero WhatsApp se uso Eccos?",
      a: "No. Eccos funziona sulla Cloud API ufficiale di Meta, non sull'automazione di WhatsApp Web, quindi non esiste alcuna sessione ricavata con il reverse engineering che i sistemi antiabuso di WhatsApp possano individuare. È la differenza rispetto ai gateway non ufficiali come Evolution API, WAHA o OpenWA, che pilotano un client ottenuto con il reverse engineering e hanno un rischio concreto di restrizioni.",
    },
    {
      q: "Cos'è la coexistence e Eccos la supporta?",
      a: "La coexistence permette a un'azienda di continuare a rispondere dall'app WhatsApp Business sul telefono mentre lo stesso numero invia e riceve anche tramite la Cloud API. Eccos la supporta e inoltra al tuo backend le risposte manuali del team come eventi echo, così il tuo sistema vede l'intera conversazione e non solo ciò che ha inviato lui.",
    },
    {
      q: "Quanto costa Eccos e cosa pago a Meta?",
      a: `Eccos Cloud si paga per numero collegato: ${first.monthly} € al mese il primo numero, +${extra.monthly} € per i numeri da 2 a 5, ${mid.monthly} € fissi da 6 a 15, ${high.monthly} € fissi da 16 a 50 e +${beyond.plusPerNumber} € per ogni numero oltre il 50, IVA esclusa. I messaggi sono illimitati in tutti i piani ed Eccos non li conta mai; Meta addebita direttamente a ogni azienda i messaggi che fa pagare, con il metodo di pagamento di quell'azienda. Ti registri e colleghi il tuo primo numero senza carta, e paghi solo quando funziona: quando ne viene consegnato il primo messaggio o il tuo software riceve il primo messaggio. Da quel momento hai ${setupHours} ore per completare la configurazione e abbonarti. Se non arriva mai a funzionare, non paghi nulla. Un numero che ${pauseDays} giorni dopo il collegamento non ha ancora iniziato a funzionare viene messo in pausa, con un avviso due giorni prima. Un secondo numero richiede l'abbonamento e puoi disdire quando vuoi, con effetto a fine periodo. Pagamento e fatture li gestisce Creem, il merchant of record. Il self-hosting è gratis con licenza MIT.`,
    },
    {
      q: "Eccos è un fornitore ufficiale dell'API di WhatsApp Business?",
      a: "Eccos Cloud è un Tech Provider verificato da Meta: Meta ha verificato l'azienda e approvato l'app di Eccos in App Review, e ogni numero si collega con l'Embedded Signup di Meta all'API ufficiale di WhatsApp Business (la Cloud API). Eccos non è un Solution Partner (BSP) e non rivende messaggi: Meta fattura direttamente a ogni azienda.",
    },
    {
      q: "Come si posiziona il prezzo di Eccos rispetto a Twilio, 360dialog o all'uso diretto della Cloud API?",
      a: `Prezzi di listino letti il ${verified}: Twilio addebita ${usd(MARKET.twilio.perMessageUsd)} per messaggio, in entrata o in uscita, oltre alle tariffe di Meta; 360dialog addebita ${MARKET.dialog360.perNumberEur} € per numero al mese senza ricarico sui messaggi; Eccos Cloud addebita ${first.monthly} € al mese per il primo numero e ${monthlyPrice(10)} € per dieci, senza costi per messaggio. Chiamare direttamente la Cloud API di Meta non ha canone da fornitore, ma onboarding, webhook, tentativi e archiviazione li costruisci tu, ed è ciò che Eccos self-hosted ti dà gratis. La tabella completa è su https://eccos.chat/it/pricing.`,
    },
    {
      q: "Posso ospitare Eccos da solo o passare da Eccos Cloud al mio server?",
      a: "Sì, entrambe le cose. Eccos ha licenza MIT e non richiede database né code esterni. Completo lo hai su Cloudflare Workers con Durable Objects; il binario Bun, anche in Docker, è un gateway più piccolo per un solo numero, che invia, riceve e inoltra, senza console. L'uscita da Eccos Cloud è documentata passo per passo su https://eccos.chat/migrate, compreso ciò che non si può esportare.",
    },
    {
      q: "Conservate i miei messaggi?",
      a: "Su Eccos Cloud la cronologia delle conversazioni viene conservata per sempre per impostazione predefinita, o per un periodo da 30 a 3650 giorni che scegli tu. I file multimediali restano con i loro messaggi. Il breve buffer di inoltro elimina il contenuto dei messaggi dopo 30 giorni per impostazione predefinita; l'operatore lo configura tra 7 e 90 giorni. L'archiviazione è fissata alla giurisdizione europea di Cloudflare. I dati non vengono mai incrociati tra aziende, né venduti o condivisi con broker di dati, né usati per la pubblicità o per addestrare modelli; la cancellazione per numero è disponibile tramite l'API. In self-hosting, niente di tutto questo arriva a noi.",
    },
    {
      q: "Mi serve una mia app Meta o devo diventare Tech Provider?",
      a: "In self-hosting porti la tua app Meta e il tuo account WhatsApp Business, ed Eccos custodisce quelle credenziali così le tue app parlano solo con la sua superficie HTTP. Su Eccos Cloud no: Meta ha esaminato e approvato l'app di Eccos, quindi un'azienda collega il proprio numero con Embedded Signup senza dover diventare a sua volta Tech Provider.",
    },
  ],
  offerDescription:
    "Eccos Cloud, per numero collegato al mese: 5 € il primo numero, messaggi illimitati. Il self-hosting è gratis con licenza MIT.",
  unitText: "numero collegato",
};

const [ban, coexistence, cost, official, compare, selfHost, , metaApp] = copy.faq;

const faqPage: FaqGroup[] = [
  {
    id: "pricing",
    title: "Prezzo e pagamento",
    items: [
      cost,
      {
        q: "Il prezzo mensile include tutto, o ci sono costi di attivazione o per messaggio?",
        a: "Il prezzo mensile per numero collegato è tutto ciò che addebita Eccos. Non ci sono costi di attivazione né costi per messaggio: i messaggi sono illimitati in tutti i piani. I prezzi non includono l'IVA, che viene aggiunta al pagamento. L'unico altro costo è ciò che Meta addebita per alcuni messaggi, e che Meta fattura direttamente alla tua azienda.",
      },
      {
        q: "Meta addebita extra i messaggi template?",
        a: "Sì. I messaggi template, quelli che un'azienda invia per iniziare una conversazione, li addebita Meta con le sue tariffe, in base al paese e alla categoria (marketing, utility, autenticazione). Le risposte entro le 24 ore successive al messaggio di un cliente sono gratuite fino a 1.000 per numero al mese; oltre, Meta le addebita. Meta fattura questi costi al metodo di pagamento dell'account WhatsApp Business della tua azienda. Eccos non partecipa a quella fattura e non aggiunge nulla.",
      },
      {
        q: "Posso provare Eccos prima di pagare?",
        a: `Sì. Collega prima il tuo numero e paga solo quando funziona. Ti registri e colleghi il tuo primo numero senza carta. Funziona quando ne viene consegnato il primo messaggio, o quando il tuo software riceve il primo messaggio da Eccos. Da quel momento hai ${setupHours} ore per completare la configurazione e abbonarti; se non lo fai, il numero resta in pausa finché non ti abboni, e nel frattempo i messaggi in arrivo vengono conservati. Se non arriva mai a funzionare, non paghi nulla. Un numero che ${pauseDays} giorni dopo il collegamento non ha ancora iniziato a funzionare viene messo in pausa, con un avviso due giorni prima. Un secondo numero richiede l'abbonamento. Puoi disdire quando vuoi dalla sezione fatturazione della console.`,
      },
      compare,
    ],
  },
  {
    id: "meta",
    title: "Account Meta, verifica e fatturazione",
    items: [
      {
        q: "Mi serve un altro fornitore oltre a Eccos?",
        a: "No. Ti serve un account business di Meta con un account WhatsApp Business, che puoi creare mentre colleghi il numero, e un metodo di pagamento in Meta per i messaggi che Meta addebita. Eccos copre il resto: il collegamento all'API ufficiale, la console, l'API e i webhook.",
      },
      {
        q: "Mi serve la verifica aziendale di Meta per iniziare?",
        a: "No. Senza verifica, Meta permette a un'azienda di avviare conversazioni con fino a 250 clienti diversi in 24 ore mobili, usando messaggi template, condivisi da tutti i numeri del suo portfolio aziendale. Verificare l'azienda, o consegnare 2.000 messaggi template di buona qualità in 30 giorni, porta il limite a 2.000. Dopo, sale automaticamente con l'uso. Ogni azienda si verifica da sola, nel proprio portfolio aziendale di Meta; Eccos non deve fare nulla.",
      },
      official,
      {
        q: "Cosa succede se Meta sospende l'app di Eccos?",
        a: "Il tuo numero, il tuo account WhatsApp Business e la tua fatturazione con Meta appartengono alla tua azienda, quindi restano tuoi. L'app WhatsApp Business sul tuo telefono non dipende da Eccos. L'invio e la ricezione tramite l'API si fermerebbero. Per passare a un altro fornitore, o a Eccos sul tuo server, scolleghi Eccos nell'app e ricolleghi il numero tramite il nuovo fornitore.",
      },
      {
        q: "Ogni azienda può pagare Meta separatamente, o posso pagare tutte in un unico posto?",
        a: "Ogni azienda paga Meta con il proprio metodo di pagamento, nel proprio account WhatsApp Business. Pagare Meta in un unico posto per più aziende richiede la linea di credito di un Solution Partner. Eccos è un Tech Provider e oggi non ne offre una.",
      },
    ],
  },
  {
    id: "phone",
    title: "Il tuo numero e l'app WhatsApp",
    items: [
      coexistence,
      {
        q: "La coexistence funziona nel mio paese?",
        a: "La coexistence funziona in ogni paese in cui Meta la offre; Eccos non aggiunge restrizioni proprie. Se il tuo numero non è idoneo, la schermata di collegamento te lo dirà. L'app deve essere WhatsApp Business (non WhatsApp personale), versione 2.24.17 o successiva, e Meta scollega il numero se l'app resta circa 14 giorni senza essere aperta. Le condizioni di Meta sono su https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users",
      },
      {
        q: "Meta non mi lascia collegare il mio numero. Cosa posso fare?",
        a: "Meta rifiuta un numero ancora legato a un altro dei suoi prodotti e segnala un solo ostacolo alla volta, quindi risolverne uno può far emergere il successivo. I soliti: il numero aggiunto, non verificato, in un altro account WhatsApp Business (spesso un'app di test per sviluppatori); l'agente Meta AI attivo nell'app; il numero collegato a una Pagina Facebook. Ogni errore, con il suo codice e i passaggi per risolverlo, è nella guida alla risoluzione dei problemi su https://docs.eccos.chat/connect-troubleshooting",
      },
      {
        q: "I messaggi che invio dal telefono o da WhatsApp Web arrivano al mio sistema?",
        a: "Sì, su un numero collegato con la coexistence. Ciò che il tuo team invia dall'app WhatsApp Business, o da WhatsApp Web collegato ad essa, arriva al tuo sistema come evento echo, così il tuo software sa quando qualcuno ha già risposto a mano. I messaggi inviati da WhatsApp per Windows non vengono replicati.",
      },
      ban,
      {
        q: "Se smetto di usare Eccos, mantengo il mio numero e l'app?",
        a: "Sì. Il numero e l'account WhatsApp Business appartengono alla tua azienda. Se te ne vai, sparisce solo il collegamento API tramite Eccos: l'app continua a funzionare sul tuo telefono come prima, e non c'è nulla da migrare né da registrare di nuovo. La cronologia delle conversazioni archiviata in Eccos viene cancellata quando chiudi l'account, quindi esporta prima ciò che ti serve.",
      },
    ],
  },
  {
    id: "api",
    title: "Inviare e ricevere dai tuoi sistemi",
    items: [
      {
        q: "Posso inviare messaggi dal mio server o da uno script?",
        a: "Sì. Qualsiasi programma che sappia fare una richiesta HTTPS può inviare: uno script Python, un server, un NAS o uno strumento di automazione. Nella console apri Chiavi API (in Configurazione, per un proprietario o admin) e crea una chiave. Il tuo programma invia poi una richiesta POST all'API di Eccos con quella chiave e il messaggio. La guida, con un esempio, è su https://docs.eccos.chat/sending-messages.",
      },
      {
        q: "Mi serve un VPS o un server pubblico?",
        a: "Non per inviare. L'invio è una richiesta HTTPS in uscita, quindi funziona da qualsiasi macchina con accesso a internet, anche un computer o un NAS in ufficio. Per ricevere messaggi sul tuo sistema serve un indirizzo HTTPS pubblico che Eccos possa chiamare. Se la tua macchina non è pubblica, un tunnel come Cloudflare Tunnel gliene dà uno. Per leggere e rispondere a mano alle conversazioni non serve alcun server: la console ha una casella di posta.",
      },
      {
        q: "Posso ricevere i messaggi sul mio endpoint HTTPS, e le richieste sono firmate?",
        a: "Sì. Nella console, in Webhook, imposti il tuo indirizzo HTTPS e un segreto di firma. Ogni richiesta è firmata con quel segreto (HMAC-SHA256 del corpo), così il tuo sistema può verificare che arrivi da Eccos. Se il tuo endpoint non risponde, Eccos riprova per circa un'ora, e puoi reinviare un lotto fallito dalla console. I dettagli sono su https://docs.eccos.chat/webhooks.",
      },
      {
        q: "C'è un limite ai messaggi che posso inviare?",
        a: "Eccos non limita quanti messaggi invii in totale: sono illimitati in tutti i piani. L'API invia fino a 60 messaggi al minuto per account WhatsApp Business per impostazione predefinita, e il limite può essere alzato su richiesta. Meta ha i suoi limiti su quanti clienti puoi contattare per primo, che crescono con la verifica e l'uso.",
      },
      {
        q: "Più persone possono usare un numero, o posso gestire più aziende?",
        a: "Sì, entrambe le cose. Inviti il tuo team in uno spazio di lavoro, con permessi diversi, e tutti leggono e rispondono alle stesse conversazioni nella console, mentre il telefono continua a funzionare con la coexistence. Per più aziende, crea uno spazio di lavoro per ciascuna: ognuno vede solo i propri numeri, conversazioni e impostazioni, e passi dall'uno all'altro nella console. Ogni spazio di lavoro ha il proprio abbonamento. Una piattaforma o un'agenzia può anche tenere i numeri di tutti i suoi clienti in un solo account: https://docs.eccos.chat/platforms",
      },
    ],
  },
  {
    id: "privacy",
    title: "Dati e GDPR",
    items: [
      {
        q: "Firmate un accordo sul trattamento dei dati ai sensi dell'articolo 28 del GDPR?",
        a: `Sì. Su Eccos Cloud la tua azienda è il titolare del trattamento ed Eccos il responsabile, ai sensi dell'articolo 28 del GDPR. L'accordo è l'allegato alle condizioni del servizio e si accetta insieme a esse: https://eccos.chat/terms`,
      },
      {
        q: "Dove sono archiviati i miei dati e chi altro li tratta?",
        a: "Eccos Cloud archivia i dati nella giurisdizione dell'Unione Europea di Cloudflare. I fornitori che li trattano per noi sono Cloudflare (hosting), Sentry (report di errori, senza contenuto dei messaggi) e Hetzner (un server di riserva in Germania che si limita a inoltrare il traffico e non ne archivia nulla). Ogni messaggio passa anche dall'API WhatsApp di Meta, che tratta i messaggi nei suoi data center, per impostazione predefinita negli Stati Uniti; la tua azienda ha un proprio account e un proprio contratto con Meta, quindi Meta è il tuo fornitore, non un sub-responsabile di Eccos. L'elenco completo dei sub-responsabili e i tempi di conservazione sono nell'allegato alle condizioni del servizio, su https://eccos.chat/terms.",
      },
      {
        q: "Per quanto tempo conservate i miei dati, e posso disattivare l'archiviazione?",
        a: "La cronologia delle conversazioni viene conservata senza limiti di tempo per impostazione predefinita; in Impostazioni puoi farla cancellare automaticamente dopo un periodo, da 30 giorni in su. La copia usata per consegnare gli eventi al tuo sistema elimina il contenuto dei messaggi dopo 30 giorni per impostazione predefinita. Puoi anche fare in modo che Eccos non conservi le tue conversazioni: un proprietario può attivare «Solo inoltro» in Impostazioni. Non vengono conservati conversazioni, contatti né file, e il contenuto di ogni messaggio viene eliminato quando il tuo server lo conferma, o dopo 72 ore. Identificativi, stati, orari e codici di errore restano da 30 a 90 giorni. In questa modalità non funzionano gli invii di massa, gli invii programmati né le conversazioni della console: https://docs.eccos.chat/relay-only. Puoi cancellare in qualsiasi momento i dati di un cliente, per numero di telefono.",
      },
    ],
  },
  {
    id: "self-host",
    title: "Self-hosting",
    items: [
      selfHost,
      {
        q: "Se passo al self-hosting più avanti, devo registrare di nuovo i miei numeri?",
        a: "No. Il numero e l'account WhatsApp Business restano tuoi, quindi li colleghi alla tua installazione tramite la tua app Meta, senza registrare di nuovo il numero. Un numero in coexistence richiede la versione per Cloudflare Workers e una tua app Meta approvata a questo scopo. La cronologia delle conversazioni non si sposta da sola: esportala da Eccos Cloud prima di andartene. I passaggi sono su https://eccos.chat/migrate.",
      },
      metaApp,
    ],
  },
];

export const it: FullLocaleContent = {
  copy,
  faqPage,
  ui: {
    ogLocale: "it_IT",
    langName: "Italiano",
    skip: "Vai al contenuto",
    primaryNav: "Navigazione principale",
    howItWorks: "Come funziona",
    pricing: "Prezzi",
    runIt: "Come usarlo",
    yourData: "I tuoi dati",
    coexistence: "Coexistence",
    faq: "Domande",
    faqLong: "Domande frequenti",
    logIn: "Accedi",
    menu: "Menu",
    langLabel: "Lingua",
    theme: { label: "Tema", auto: "automatico", light: "chiaro", dark: "scuro" },
    ogDescription:
      "Uno o cinquanta numeri, tuoi o dei tuoi clienti. Prezzo per numero, nessun costo di Eccos per messaggio. Ospitalo tu, oppure lo gestiamo noi per te.",
    ogImageAlt: "Eccos, gateway open source per WhatsApp",
    disclaimer:
      "Eccos è un progetto indipendente e non è affiliato, approvato né sponsorizzato da Meta Platforms. WhatsApp è un marchio di Meta.",
    product: "Prodotto",
    privacy: "Privacy",
    terms: "Termini",
    dataDeletion: "Cancellazione dei dati",
    legalNotice: "Note legali",
    migration: "Migrazione",
    connect: "Contatti",
    faqBand: {
      label: "Domande frequenti",
      headingPlain: "Quello che si chiede ",
      headingPx: "prima di collegare",
      moreBefore: "Altre risposte, su API, Meta e GDPR, sono nelle ",
      moreLink: "domande frequenti",
    },
  },
  landing: {
    title: "Eccos · gateway open source per l'API di WhatsApp Business",
    description:
      "Gateway WhatsApp open source sull'API ufficiale di WhatsApp Business (Cloud API di Meta). Prezzo fisso per numero collegato da 5 € al mese, senza costi né ricarichi per messaggio, con coexistence con l'app WhatsApp Business. Ospitalo gratis sul tuo server, oppure lo gestiamo noi per te.",
  },
  faqPageText: {
    title: "Domande frequenti su Eccos: prezzo, Meta, API e GDPR",
    description:
      "Risposte a ciò che si chiede prima di scegliere Eccos: cosa include il prezzo, cosa addebita Meta, quando inizi a pagare, la coexistence con l'app WhatsApp Business, l'API, i webhook e il GDPR.",
    h1: "Domande frequenti",
    ledeBefore: "Quello che ci chiedono prima di collegare un numero, raggruppato per argomento. Se il tuo dubbio non c'è, scrivici a ",
    topics: "Argomenti",
  },
  pricingPage: {
    title: "Prezzi di Eccos: API di WhatsApp Business da 5 € per numero, senza costi per messaggio",
    description: `Eccos Cloud costa ${first.monthly} € al mese per il primo numero WhatsApp, ${monthlyPrice(5)} € per cinque e ${monthlyPrice(10)} € per dieci, con messaggi illimitati e nessun ricarico sulle tariffe di Meta. Il self-hosting è gratis. Confronto con Twilio, 360dialog e la Cloud API usata direttamente.`,
    h1: "Prezzi di Eccos: l'API di WhatsApp Business per numero, senza costi per messaggio",
    lede: `Eccos Cloud costa <strong>${eur(first.monthly)} al mese per il primo numero WhatsApp</strong>, ${eur(monthlyPrice(5))} per cinque e ${eur(monthlyPrice(10))} per dieci. I messaggi sono illimitati in tutti i piani: Eccos non addebita costi per messaggio né applica ricarichi sulle tariffe di Meta, e Meta fattura direttamente a ogni azienda le sue conversazioni. Ospitare tu lo stesso codice, con licenza ${SITE.license}, è gratis.`,
    tariff: {
      h2: "La tariffa di Eccos Cloud",
      table: {
        label: "Tariffa di Eccos Cloud",
        head: ["Numeri collegati", "Al mese, IVA esclusa"],
        rows: [
          ["Il primo numero", eur(first.monthly)],
          ["Numeri da 2 a 5", `+${eur(extra.monthly)} per numero`],
          ["Da 6 a 15 numeri", `${eur(mid.monthly)} fissi`],
          ["Da 16 a 50 numeri", `${eur(high.monthly)} fissi`],
          ["Oltre 50", `${eur(high.monthly)} + ${eur(beyond.plusPerNumber)} per ogni numero oltre il 50`],
          ["Messaggi", "Illimitati, in tutti i piani"],
        ],
      },
      note: "L'unica metrica è il numero collegato. In entrata, in uscita, template, file multimediali e le risposte che il tuo team scrive dal telefono non vengono contati.",
    },
    examples: {
      h2: "Quanto paghi in base ai tuoi numeri",
      table: {
        label: "Esempi di prezzo",
        head: ["Numeri WhatsApp", "Eccos Cloud al mese"],
        rows: [1, 3, 5, 10, 30, 60].map((n) => [String(n), eur(monthlyPrice(n))]),
      },
    },
    meta: {
      h2: "Cosa paghi a Meta",
      html: "Le tariffe di WhatsApp le addebita Meta, non Eccos. Ogni azienda collega il proprio account WhatsApp Business con il proprio metodo di pagamento, e Meta le fattura i messaggi template in base al paese e alla categoria (marketing, utility, autenticazione). Le risposte entro la finestra di assistenza di 24 ore sono gratuite fino a 1.000 per numero al mese; oltre, Meta le addebita. Eccos è un Tech Provider, e Meta non permette ai Tech Provider di fatturare l'uso dei messaggi: per questo qui non ci sono contatori, né ricarichi, né saldo da ricaricare.",
    },
    compare: {
      h2: "Confronto con altri modi di usare l'API di WhatsApp Business",
      table: {
        label: "Confronto dei prezzi",
        head: ["Opzione", "Canone del fornitore", "Dieci numeri, 20.000 messaggi al mese"],
        rows: [
          ["Eccos Cloud", `${eur(first.monthly)} il primo numero, poi a scaglioni; nessun costo per messaggio`, eur(monthlyPrice(10))],
          ["Eccos self-hosted", "Gratis (MIT); paghi la tua infrastruttura", "0 € a Eccos"],
          ["Cloud API di Meta, diretta", "Nessun canone; costruisci e gestisci tu l'integrazione", "0 € di canone"],
          ["360dialog", `${MARKET.dialog360.perNumberEur} € per numero al mese, nessun ricarico sui messaggi`, eur(MARKET.dialog360.perNumberEur * 10)],
          ["Twilio", `${usd(MARKET.twilio.perMessageUsd)} per messaggio, in entrata o in uscita, nessun canone fisso`, usd(MARKET.twilio.perMessageUsd * 20000)],
        ],
      },
      html: `Prezzi di listino letti sulla pagina dei prezzi di ciascun fornitore (<a href="${MARKET.dialog360.source}" rel="noreferrer">360dialog</a>, <a href="${MARKET.twilio.source}" rel="noreferrer">Twilio</a>) il ${verified}; in ogni caso le tariffe di Meta sono a parte. Il prezzo non è tutto: 360dialog e Twilio sono aziende con team di assistenza e accordi sul livello di servizio, ed Eccos è un progetto open source gestito da una sola persona. In cambio, Eccos offre il prezzo per numero, la <a href="/it/coexistence">coexistence con l'app WhatsApp Business</a>, l'archiviazione nella giurisdizione europea di Cloudflare e una <a href="/migrate">uscita documentata verso il tuo server</a>.`,
    },
    selfHost: {
      h2: "Quanto costa ospitarlo da te",
      html: `Niente a Eccos: il codice è lo stesso e la licenza è ${SITE.license}. Su Cloudflare paghi il piano Workers da 5 $ al mese richiesto dai Durable Objects, e fino a circa mezzo milione di eventi al mese quel canone è tutta la spesa. C'è anche il binario Bun, o Docker, per qualsiasi server: un gateway più piccolo per un solo numero, che invia, riceve e inoltra, senza console. In self-hosting porti la tua app Meta; su Eccos Cloud usi la nostra, già approvata. Il codice e le guide sono su <a href="${SITE.repo}" rel="noreferrer">GitHub</a>.`,
    },
    pay: {
      h2: "Quando paghi e come disdire",
      html: `Collega prima il tuo numero e paga solo quando funziona. Ti registri e colleghi il tuo primo numero senza carta. Funziona quando ne viene consegnato il primo messaggio o il tuo software riceve il primo messaggio da Eccos, e da quel momento hai ${setupHours} ore per completare la configurazione e abbonarti; altrimenti il numero resta in pausa finché non ti abboni. Se non arriva mai a funzionare, non paghi nulla. Un numero che ${pauseDays} giorni dopo il collegamento non ha ancora iniziato a funzionare viene messo in pausa, con un avviso due giorni prima. Un secondo numero richiede l'abbonamento. Puoi disdire quando vuoi, con effetto alla fine del periodo pagato. Pagamento e fatture li gestisce Creem come merchant of record. Le condizioni complete sono nei <a href="/terms">termini</a>.`,
      cta: "Crea il tuo account",
    },
  },
  coexistencePage: {
    title: "Coexistence di WhatsApp: l'app Business e l'API sullo stesso numero — Eccos",
    description: `Cos'è la coexistence di WhatsApp, come collegare all'API ufficiale un numero che già usi nell'app WhatsApp Business senza toglierlo dal telefono, cosa riceve il tuo backend e quali limiti pone Meta. Con Eccos, da ${price} € al mese per numero.`,
    h1: "Coexistence di WhatsApp: l'app Business e l'API sullo stesso numero",
    lede: `La coexistence di WhatsApp è il modo ufficiale di Meta per collegare all'API di WhatsApp Business (la Cloud API) un numero già usato nell'app WhatsApp Business, <strong>senza toglierlo dal telefono</strong>. Il team continua a rispondere a mano dall'app, il tuo software invia e riceve tramite l'API su quello stesso numero, ed Eccos inoltra al tuo backend entrambi i lati della conversazione. Eccos supporta la coexistence in tutti i piani, da ${price} € al mese per numero, e anche in self-hosting su Cloudflare Workers.`,
    sections: [
      {
        h2: "Come collegare un numero con la coexistence su Eccos",
        items: [
          `Crea il tuo account su <a href="${SITE.signup}">app.eccos.chat</a> e apri <strong>Numeri</strong>.`,
          "Collega il numero con l'Embedded Signup di Meta e scegli <strong>«Su WhatsApp Business»</strong>. L'altra opzione, per i numeri nuovi, toglie dall'app un numero che oggi è su WhatsApp.",
          "Eccos chiede a Meta la sincronizzazione di contatti e cronologia delle chat entro le 24 ore che Meta concede per farlo, e li archivia insieme al resto delle tue conversazioni.",
          "In <strong>Webhook</strong>, imposta l'URL del tuo backend. Da quel momento riceve tutti gli eventi del numero, firmati con HMAC e con nuovi tentativi.",
        ],
        paras: [
          "L'azienda non deve creare un'app Meta né diventare Tech Provider: usa l'app di Eccos, che Meta ha già esaminato e approvato. Con Eccos in self-hosting, l'app Meta e quell'approvazione sono tue.",
        ],
      },
      {
        h2: "Cosa riceve il tuo backend",
        items: [
          "<strong>I messaggi dei clienti</strong>, come su qualsiasi numero API.",
          "<strong>Ciò che il team scrive dal telefono</strong>: il testo arriva come evento <code>echo</code> e tutto il resto (foto, note vocali, documenti, pulsanti premuti, modifiche e messaggi eliminati) come <code>message_echo</code>.",
          "<strong>Gli stati di consegna e di lettura</strong>, anche dei messaggi inviati dall'app.",
        ],
        paras: [
          'Così il tuo sistema vede l\'intera conversazione, non solo ciò che ha inviato: può saltare un promemoria se la reception ha già risposto a mano. Il formato di ogni evento è nel <a href="https://docs.eccos.chat/event-reference">riferimento degli eventi</a>.',
        ],
      },
      {
        h2: "Requisiti e limiti posti da Meta",
        items: [
          "Deve essere l'app <strong>WhatsApp Business</strong>, versione 2.24.17 o successiva. WhatsApp personale non è idoneo.",
          "Un numero in coexistence ha una capacità fissa di <strong>20 messaggi al secondo</strong> tramite l'API.",
          "Si sincronizza la cronologia delle chat individuali degli ultimi <strong>180 giorni</strong>; i file multimediali, solo quelli degli ultimi 14 giorni. I gruppi non vengono sincronizzati.",
          "Nell'app vengono disattivati i messaggi effimeri, quelli da visualizzare una sola volta e la posizione in tempo reale, e le liste broadcast diventano di sola lettura.",
          "L'app va aperta ogni tanto sul telefono principale: Meta scollega il numero dopo circa 14 giorni di inattività.",
          "I messaggi inviati dall'app restano gratuiti; quelli inviati tramite l'API si pagano a Meta con le sue tariffe della Cloud API.",
        ],
        paras: [
          `Sono condizioni di Meta, uguali con qualsiasi fornitore, tratte dalla sua <a href="${metaDoc}" rel="noreferrer">documentazione sulla coexistence</a> il 16 novembre 2026.`,
        ],
      },
      {
        h2: "Quanto costa",
        paras: [
          `Su Eccos Cloud, ${price} € al mese per il primo numero e meno per ciascuno dei successivi, con messaggi illimitati: le risposte che il tuo team scrive dal telefono non vengono né contate né addebitate. La tariffa completa è nella <a href="/it/pricing">pagina dei prezzi</a>. Il confronto con gli altri fornitori è nella <a href="/it/coexistence-providers">pagina di confronto</a>.`,
        ],
        cta: "Crea il tuo account",
      },
    ],
  },
  providersPage: {
    title: "Fornitori di coexistence per WhatsApp: prezzi e limiti a confronto",
    description: `Nove fornitori, e Meta direttamente, per usare l'API di WhatsApp su un numero che resta sul telefono. Prezzi di listino letti sulla pagina di ciascuno il ${verified}, a cosa serve ognuno e cosa verificare prima.`,
    h1: "Fornitori di coexistence per WhatsApp a confronto",
    lede: `Per collegare WhatsApp al tuo CRM o alla tua applicazione <strong>e continuare a rispondere dall'app WhatsApp Business</strong> ti serve un fornitore che supporti la <a href="/it/coexistence">coexistence</a>. Da uno a cinque numeri, il più economico che abbiamo trovato è kirim.dev. Eccos costa ${eur(first.monthly)} per il primo numero, è open source e puoi portarlo sul tuo server. Eccos lo facciamo noi, quindi verifica anche noi: le fonti sono collegate sotto la tabella.`,
    table: {
      label: "Confronto tra fornitori di coexistence per WhatsApp",
      head: ["Fornitore", "Un numero, al mese", "Cinque numeri, al mese", "Tariffa del fornitore per messaggio", "Da sapere"],
      rows: [
        ["Eccos Cloud", eur(first.monthly), eur(monthlyPrice(5)), "Nessuna", "Open source, con una guida per portarlo sul tuo server. Lo gestisce una sola persona"],
        ["kirim.dev", usd(MARKET.kirim.oneUsd), usd(MARKET.kirim.fiveUsd), "Nessuna", "Il prezzo più basso di questa tabella da uno a cinque numeri"],
        ["easyCoexistence", usd(MARKET.easyCoexistence.perNumberUsd), usd(MARKET.easyCoexistence.perNumberUsd * 5), "Nessuna", "Collega anche altri canali"],
        ["Dualhook", usd(MARKET.dualhook.oneUsd), usd(MARKET.dualhook.fiveUsd), "Nessuna", "Meta invia i messaggi direttamente al tuo server. Non ne conserva nessuno"],
        ["WAIA Connect", usd(MARKET.waia.oneUsd), usd(MARKET.waia.fiveUsd), "Nessuna", "14 giorni di prova senza carta"],
        ["Kapso", "0 $, fino a 2.000 messaggi", usd(MARKET.kapso.fiveUsd), "Nessuna entro i messaggi del piano", "Include una inbox per il team e agenti IA"],
        ["360dialog", eur(MARKET.dialog360.perNumberEur), eur(MARKET.dialog360.perNumberEur * 5), "Nessuna", "Assistenza 24/7 con un impegno sulla prima risposta"],
        ["Telnyx", "Nessun canone fisso", "Nessun canone fisso", usd(MARKET.telnyx.perMessageUsd), "Paghi a consumo"],
        ["Twilio", "Nessun canone fisso", "Nessun canone fisso", usd(MARKET.twilio.perMessageUsd), "La sua guida di attivazione chiede di eliminare prima l'account WhatsApp: non va bene se vuoi tenere l'app"],
        ["Meta direttamente", "Nessun canone fisso", "Nessun canone fisso", "Nessuna", "Devi essere tu Solution Partner o Tech Provider"],
      ],
    },
    note: `Prezzi al netto delle imposte, nella valuta pubblicata da ciascun fornitore, letti il ${verified}: <a href="${MARKET.kirim.source}" rel="noreferrer">kirim.dev</a>, <a href="${MARKET.easyCoexistence.source}" rel="noreferrer">easyCoexistence</a>, <a href="${MARKET.dualhook.source}" rel="noreferrer">Dualhook</a>, <a href="${MARKET.waia.source}" rel="noreferrer">WAIA Connect</a>, <a href="${MARKET.kapso.source}" rel="noreferrer">Kapso</a>, <a href="${MARKET.dialog360.source}" rel="noreferrer">360dialog</a>, <a href="${MARKET.telnyx.source}" rel="noreferrer">Telnyx</a>, <a href="${MARKET.twilio.source}" rel="noreferrer">Twilio</a> e la sua <a href="${MARKET.twilioSignUp}" rel="noreferrer">guida di attivazione</a>. Le tariffe di Meta sui messaggi sono a parte con tutti.`,
    sections: [
      {
        h2: "Quale fa per te",
        items: [
          "<strong>Il prezzo più basso per pochi numeri</strong>: kirim.dev.",
          `<strong>Open source, dati conservati nell'UE e un'uscita verso il tuo server</strong>: Eccos. Da sei a quindici numeri costa ${eur(mid.monthly)} in totale.`,
          "<strong>Nessuna copia dei tuoi messaggi presso il fornitore</strong>: Dualhook, oppure Eccos con la modalità <a href=\"https://docs.eccos.chat/relay-only\">solo inoltro</a> attiva.",
          "<strong>Un'azienda con un team di assistenza alle spalle</strong>: 360dialog.",
          "<strong>Inbox e agenti IA pronti all'uso</strong>: Kapso.",
        ],
        paras: [],
      },
      {
        h2: "Cosa chiedere a qualsiasi fornitore prima di collegarti",
        items: [
          "Quello che il tuo team scrive dal telefono arriva al tuo webhook? Senza, il tuo CRM vede solo metà della conversazione.",
          "Importa la cronologia delle chat? Meta lo permette solo nelle prime 24 ore dopo il collegamento.",
          "Cosa conserva, dove e per quanto tempo?",
          "Come te ne vai, e cosa perdi quando lo fai?",
          "Chi risponde quando qualcosa si rompe, e in quanto tempo?",
        ],
        paras: [
          "I limiti posti da Meta sono gli stessi con tutti. Sono nella <a href=\"/it/coexistence\">pagina sulla coexistence</a>.",
        ],
      },
      {
        h2: "Provalo con il tuo numero",
        paras: [
          "Colleghi il primo numero a Eccos senza carta e paghi solo quando funziona. Se il tuo CRM è su Supabase, c'è una <a href=\"https://docs.eccos.chat/supabase\">guida passo passo</a> con il codice, in inglese.",
        ],
        cta: "Crea il tuo account",
      },
    ],
  },
};
