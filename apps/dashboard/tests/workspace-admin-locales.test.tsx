import { describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { BillingStatus } from "@eccos/gateway-contract";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/**
 * Billing, members, settings, webhooks, API keys and attach-by-token, rendered
 * in Spanish, Italian and Portuguese: the chrome is translated, money and dates
 * follow the locale, and none of the English leaks through.
 */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; children: ReactNode; className?: string }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
  useRouter: () => ({ invalidate: async () => {}, navigate: async () => {} }),
}));

const { LocaleProvider } = await import("../src/i18n/context");
const { BillingScreen } = await import("../src/routes/billing");
const { MembersView } = await import("../src/routes/members");
const { InvitationsView } = await import("../src/routes/invitations");
const { SettingsView } = await import("../src/routes/settings");
const { ApiKeysView } = await import("../src/routes/api-keys");
const { AttachTokenPage } = await import("../src/routes/numbers_.attach-token");
const { FromMetaPanel, ReceiverNotices, ReceiverReference } = await import("../src/routes/webhooks");
const { BesidesMessages } = await import("../src/components/dashboard/besides-messages");
const { ForwardingTargetPanel } = await import("../src/components/dashboard/forwarding-target");
const { InvitationsTable } = await import("../src/components/dashboard/invitations-table");
const { nextNumberNote, tierNote } = await import("../src/billing/plan");
const { en: billingEn } = await import("../src/messages/billing/en");
const { es: billingEs } = await import("../src/messages/billing/es");
const { membersError } = await import("../src/lib/members-error");
const { en: membersEn } = await import("../src/messages/members/en");
const { es: membersEs } = await import("../src/messages/members/es");
const { en: errorsEn } = await import("../src/messages/errors/en");

type Locale = "es" | "it" | "pt";
const inLocale = (locale: Locale, node: ReactNode) => renderToStaticMarkup(<LocaleProvider initial={locale}>{node}</LocaleProvider>);
const plain = (value: string) =>
  value.replace(/ /g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const text = (html: string) => plain(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

const NOW = Date.UTC(2026, 10, 25, 10, 42);
const DEC_25 = Date.UTC(2026, 11, 25, 9, 0);

function page(billingStatus: BillingStatus) {
  const phones = ["+34 612 345 678", "+34 611 222 333"];
  return {
    billing: { billingStatus, numbers: 2, monthlyEuros: 8, hasCustomer: true, explicitStatus: true, canAddNumber: true },
    phones,
    canManage: true,
    window: { activatedAt: null, pausesAt: null, pauseReason: null },
    charge: { nextChargeAt: DEC_25, periodEndsAt: DEC_25 },
    payments: [{ id: "tran_1", at: Date.UTC(2026, 10, 25), amountCents: 968, currency: "EUR", status: "paid" }],
  };
}

describe("/billing in Spanish", () => {
  const html = text(inLocale("es", <BillingScreen page={{ ok: true, data: page("active") }} now={NOW} />));

  test("the page, the plan and the next charge speak Spanish, with prices and dates by locale", () => {
    expect(html).toContain("Facturación");
    expect(html).toContain("Tu suscripción está activa. Todo funciona.");
    expect(html).toContain("2 números, 8 € al mes + IVA. Próximo cobro el 25 dic 2026.");
    expect(html).toContain("Primer número");
    expect(html).toContain("Número adicional");
    expect(html).toContain("9,68 €");
    expect(html).toContain("Pagado");
    expect(html).toContain("Descargar facturas");
    expect(html).toContain("Añadir un tercer número sumaría 3 €, así que serían 11 € al mes.");
  });

  test("no English is left on the page", () => {
    for (const english of ["Total per month", "Next charge", "Payment method", "Download invoices", "Cancel subscription", "Extra number"]) {
      expect(html).not.toContain(english);
    }
  });

  test("a closed workspace says what stopped and what still works", () => {
    const closed = text(inLocale("es", <BillingScreen page={{ ok: true, data: page("closed") }} now={NOW} />));
    expect(closed).toContain("No hay ninguna suscripción activa. No se ha borrado nada.");
    expect(closed).toContain("Detenido por ahora:");
    expect(closed).toContain("Empezar suscripción · 8 €/mes");
  });

  test("Italian and Portuguese price the same plan in their own words", () => {
    const it = text(inLocale("it", <BillingScreen page={{ ok: true, data: page("active") }} now={NOW} />));
    expect(it).toContain("Il tuo abbonamento è attivo. Tutto funziona.");
    expect(it).toContain("2 numeri, 8 € al mese + IVA.");
    const pt = text(inLocale("pt", <BillingScreen page={{ ok: true, data: page("active") }} now={NOW} />));
    expect(pt).toContain("Sua assinatura está ativa. Tudo está funcionando.");
    expect(pt).toContain("2 números");
  });

  test("the plan notes carry the locale's money", () => {
    expect(plain(nextNumberNote(5, "es", billingEs.plan))).toBe("Añadir un sexto número sumaría 2 €, así que serían 19 € al mes.");
    expect(plain(tierNote(3, "es", billingEs.plan) ?? "")).toBe("A partir de seis números el precio deja de subir: 19 € al mes hasta quince.");
    expect(nextNumberNote(5, "en", billingEn.plan)).toBe("Adding a sixth number would add €2, so €19 per month.");
  });
});

describe("/members in Spanish", () => {
  const members = {
    organizationId: "org-a",
    callerRole: "admin",
    members: [
      { memberId: "m1", name: "Olga", email: "olga@example.test", role: "owner", joinedAt: NOW, isSelf: false },
      { memberId: "m2", name: "Ana", email: "ana@example.test", role: "admin", joinedAt: NOW, isSelf: true },
      { memberId: "m3", name: "Pau", email: "pau@example.test", role: "viewer", joinedAt: NOW, isSelf: false },
    ],
    invitations: [
      { id: "i1", email: "new@example.test", role: "operator", inviterName: "Ana", expiresAt: Date.now() + 3 * 86_400_000 + 60_000, expired: false },
    ],
  };
  const html = text(inLocale("es", <MembersView page={members} />));

  test("the page, the tables and the roles", () => {
    for (const word of ["Miembros", "Invitar miembro", "Invitaciones pendientes", "Propietario", "Lector", "Operador", "Invitado por", "en 3 días", "Tú"]) {
      expect(html).toContain(word);
    }
    for (const english of ["Invite member", "Pending invitations", "Invited by", "Viewer", "Owner"]) expect(html).not.toContain(english);
  });

  test("an empty invitations list explains itself in Spanish", () => {
    const empty = text(inLocale("es", <InvitationsTable invitations={[]} onChanged={() => {}} />));
    expect(empty).toContain("No hay invitaciones pendientes");
    expect(empty).toContain("Caduca a los 7 días");
  });

  test("a refusal is worded from its key, in the active language", () => {
    const refused = { ok: false as const, error: "ownerProtected" as const };
    expect(membersError(refused, membersEs.errors, errorsEn.failure)).toBe("Solo un propietario puede cambiar o quitar a otro propietario.");
    expect(membersError(refused, membersEn.errors, errorsEn.failure)).toBe("Only an owner can change or remove another owner.");
  });
});

describe("/invitations in Italian", () => {
  test("the acceptance screen and its refusal", () => {
    const html = text(
      inLocale(
        "it",
        <InvitationsView
          invitation={{ ok: false, kind: "unavailable", code: "unavailable" }}
          error={null}
          pending={false}
          onAccept={() => {}}
          onRetry={() => {}}
          signedInAs="ana@example.test"
          hasWorkspace
          signingOut={false}
          onSignOut={() => {}}
        />,
      ),
    );
    expect(html).toContain("Impossibile aprire questo invito");
    expect(html).toContain("Questo invito non è disponibile per l'account");
    expect(html).toContain("Accesso eseguito come");
  });
});

describe("/settings in Portuguese", () => {
  test("the workspace, conversation history and two-factor panels", () => {
    const html = text(
      inLocale(
        "pt",
        <SettingsView
          accountId="account-a"
          workspace={{ id: "org-a", name: "Citta", role: "owner,admin" }}
          canAdminister
          retention={{ ok: true, data: 90 }}
          twoFactorEnabled={false}
        />,
      ),
    );
    for (const word of ["Configurações", "Espaço de trabalho", "Proprietário, Admin", "Histórico de conversas", "Apagar após 90 dias", "Verificação em duas etapas"]) {
      expect(html).toContain(word);
    }
    expect(html).not.toContain("Conversation history");
  });

  test("a role without administer is told who manages it", () => {
    const html = text(inLocale("es", <SettingsView accountId="account-a" canAdminister={false} billingOn />));
    expect(html).toContain("Lo gestiona un propietario o admin");
    expect(html).toContain("la facturación y el historial de conversaciones");
  });
});

describe("/api-keys in Spanish", () => {
  const keys = {
    ok: true as const,
    data: [
      { keyId: "key_live", label: "prod", createdAt: NOW, revokedAt: null },
      { keyId: "key_old", label: null, createdAt: NOW - 86_400_000, revokedAt: NOW },
    ],
  };

  test("the panel speaks Spanish and the curl sample stays as it is", () => {
    const html = text(inLocale("es", <ApiKeysView canAdminister keys={keys} wabaId="1234567890" gatewayOrigin="https://api.eccos.chat" />));
    for (const word of ["Claves de API", "Crear clave", "Sin etiqueta", "Revocar", "Revocada", "Enviar un mensaje"]) expect(html).toContain(word);
    expect(html).toContain("https://api.eccos.chat/v1/wabas/1234567890/messages");
    expect(html).toContain("Authorization: Bearer <API_KEY>");
    expect(html).not.toContain("Create key");
  });

  test("a role that may not administer is refused in Italian", () => {
    const html = text(inLocale("it", <ApiKeysView canAdminister={false} keys={keys} />));
    expect(html).toContain("Solo proprietari o admin");
  });
});

describe("/webhooks in Spanish", () => {
  test("the From Meta panel and the forwarding reference", () => {
    const meta = text(inLocale("es", <FromMetaPanel callbackUrl="https://gw.example/webhook" connectedAt="2026-11-01T10:00:00Z" wabaId="W1" />));
    expect(meta).toContain("Desde Meta");
    expect(meta).toContain("URL de recepción");
    expect(meta).toContain("Volver a suscribir");
    const reference = text(inLocale("es", <ReceiverReference />));
    expect(reference).toContain("Referencia del reenvío");
    expect(reference).toContain("cualquier 2xx");
    expect(reference).toContain("x-eccos-signature");
  });

  test("the switches for notices and imported history", () => {
    const row = text(inLocale("es", <BesidesMessages notices platform={false} history undelivered={2} canChange />));
    expect(row).toContain("Además de los mensajes, enviar");
    expect(row).toContain("Avisos de plantillas y números");
    expect(row).toContain("Una plantilla rechazada, un número desconectado…");
    expect(row).toContain("Ver qué llega");
    expect(row).toContain("Historial importado");
    expect(row).toContain("2 mensajes de este número no llegaron.");
    expect(row).toContain("Volver a enviar");
  });

  test("the forwarding target form and the paused notice", () => {
    const target = text(
      inLocale("es", <ForwardingTargetPanel config={{ url: null, hasSecret: false } as never} retentionDays={30} />),
    );
    expect(target).toContain("Sin destino de reenvío");
    expect(target).toContain("30 días después de llegar");
    const notice = text(
      inLocale(
        "es",
        <ReceiverNotices config={{ url: "https://x.test", hasSecret: true, circuitOpenUntil: NOW + 60_000, consecutiveFailures: 5 } as never} now={NOW} retentionDays={30} />,
      ),
    );
    expect(notice).toContain("Reenvío en pausa hasta");
    expect(notice).toContain("5 intentos fallidos");
  });
});

describe("attach by token in Italian", () => {
  test("the unlisted page", () => {
    const html = text(inLocale("it", <AttachTokenPage />));
    expect(html).toContain("Collega con token");
    expect(html).toContain("Token di accesso Meta");
    expect(html).toContain("Collega numero");
  });
});
