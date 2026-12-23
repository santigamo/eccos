import { describe, expect, mock, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  AccountResources,
  CoexistenceResource,
  CoexistenceSyncStatus,
  WabaCapabilities,
} from "@eccos/gateway-contract";
import { readinessOf } from "./helpers/capabilities";

/**
 * Rendering contract for the /numbers table (eccos-lpk).
 *
 * The Embedded Signup callback now provisions before it hands the operator
 * back, so a `pending` row is the tail case rather than the normal one — and
 * the tail is exactly what used to be a bare amber tag with no explanation and
 * no way out. These tests pin the two halves of the fix: pending says what it
 * means, and the row that can still change carries the action.
 *
 * Same import gymnastics as `numbers-screen.test.tsx`: the component imports
 * `src/server/gateway.ts`, which pulls `cloudflare:workers` and
 * `@tanstack/react-start`, so both are mocked BEFORE the real import. React's
 * own `react-dom/server` needs no DOM.
 */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

// SPREAD, not replaced: see the same note in tests/nav-setup.test.tsx.
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; search?: { wabaId?: string }; children: React.ReactNode; className?: string }) => (
    <a href={props.search?.wabaId ? `${props.to}?wabaId=${props.search.wabaId}` : props.to} className={props.className}>
      {props.children}
    </a>
  ),
}));

const { NumbersTable } = await import("../src/components/dashboard/numbers-table");
const { recheckNotice } = await import("../src/lib/provisioning-copy");
const { LocaleProvider } = await import("../src/i18n/context");
const { StorageModeContext } = await import("../src/lib/storage-mode");

type Status = "pending" | "active" | "failed" | "disconnected";

/** Default coexistence state: an ordinary number that owes Meta nothing. */
function coexistenceOf(status: CoexistenceSyncStatus): CoexistenceResource {
  return {
    onboardingType: status === "not_applicable" ? "standard" : "coexistence",
    verifiedOnboardingType: status === "not_coexistence" ? "standard" : null,
    status,
    deadlineAt: null,
    contactsStartedAt: null,
    contactsRequestId: null,
    historyStartedAt: null,
    historyRequestId: null,
    error: null,
  };
}

function resources(
  ...wabas: Array<{
    wabaId: string;
    status: Status;
    phones: number;
    coexistence?: CoexistenceSyncStatus;
    send?: Partial<WabaCapabilities["send"]>;
    reference?: string;
  }>
): AccountResources {
  return {
    account: { accountId: "account-a", name: "Account A", createdAt: 1 },
    keys: [],
    wabas: wabas.map((waba) => ({
      accountId: "account-a",
      wabaId: waba.wabaId,
      callbackUrl: null,
      createdAt: 1,
      provisionedAt: waba.status === "active" ? 2 : null,
      status: waba.status,
      provisioningError: waba.status === "failed" ? "subscribed_apps failed with HTTP 400" : null,
      reference: waba.reference ?? null,
      phones: Array.from({ length: waba.phones }, (_, index) => ({
        phoneNumberId: `${waba.wabaId}-phone-${index}`,
        displayPhoneNumber: `+34 600 000 00${index}`,
      })),
      coexistence: coexistenceOf(waba.coexistence ?? "not_applicable"),
      disconnection: waba.status === "disconnected" ? { reason: "partner_removed" as const, at: Date.UTC(2026, 10, 20, 9, 30) } : null,
      ...readinessOf(waba.status, waba.send),
    })),
    phones: [],
  };
}

function render(state: AccountResources): string {
  return renderToStaticMarkup(<NumbersTable resources={state} />);
}

function text(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

describe("NumbersTable", () => {
  test("each number shows its WABA's platform reference, read-only, in every locale", () => {
    const state = resources(
      { wabaId: "waba-a", status: "active", phones: 1, reference: "customer-42" },
      { wabaId: "waba-b", status: "active", phones: 1 },
    );
    const html = render(state);
    expect(text(html)).toContain("Reference");
    expect(html.match(/<span class="font-mono text-xs text-muted-foreground">([^<]*)<\/span>/g)).toEqual([
      '<span class="font-mono text-xs text-muted-foreground">customer-42</span>',
    ]);
    expect(html).not.toContain("<input");
    const headers = { es: "Referencia", it: "Riferimento", pt: "Referência" } as const;
    for (const [locale, header] of Object.entries(headers)) {
      const localized = renderToStaticMarkup(
        <LocaleProvider initial={locale as keyof typeof headers}>
          <NumbersTable resources={state} />
        </LocaleProvider>,
      );
      expect(text(localized)).toContain(header);
    }
  });

  test("a live number with no forwarding target gets a NEXT note with its three doors", () => {
    const state = resources({ wabaId: "waba-a", status: "active", phones: 1 });
    const html = renderToStaticMarkup(<NumbersTable resources={state} nextWabaId="waba-a" />);
    expect(text(html)).toContain("This number is live. Reply to customers from Conversations");
    for (const to of ["/conversations", "/webhooks", "/api-keys"]) expect(html).toContain(`href="${to}?wabaId=waba-a"`);
    // A note, never a success banner.
    expect(html).not.toContain("border-l-");

    const relay = renderToStaticMarkup(
      <StorageModeContext.Provider value={{ mode: "relay", purge: "done", canChange: true }}>
        <NumbersTable resources={state} nextWabaId="waba-a" />
      </StorageModeContext.Provider>,
    );
    expect(text(relay)).toContain("This number is live. To receive events in your own system, set a forwarding target");
    expect(relay).not.toContain("/conversations");

    const quiet = (status: Status, nextWabaId?: string) =>
      text(
        renderToStaticMarkup(
          <NumbersTable resources={resources({ wabaId: "waba-a", status, phones: 1 })} nextWabaId={nextWabaId} />,
        ),
      );
    // The route passes no WABA when a target exists or its read failed.
    expect(quiet("active")).not.toContain("is live");
    expect(quiet("pending", "waba-a")).not.toContain("is live");
  });

  test("the NEXT note counts and links the selected WABA only", () => {
    // The target read describes ONE WABA. Another WABA's live numbers say
    // nothing about it, so they neither raise the note nor join its count.
    const both = resources(
      { wabaId: "waba-a", status: "active", phones: 2 },
      { wabaId: "waba-b", status: "active", phones: 1 },
    );
    const html = renderToStaticMarkup(<NumbersTable resources={both} nextWabaId="waba-b" />);
    expect(text(html)).toContain("This number is live.");
    expect(html).toContain('href="/webhooks?wabaId=waba-b"');
    expect(html).not.toContain("?wabaId=waba-a");
    const none = resources(
      { wabaId: "waba-a", status: "active", phones: 2 },
      { wabaId: "waba-b", status: "pending", phones: 1 },
    );
    expect(text(renderToStaticMarkup(<NumbersTable resources={none} nextWabaId="waba-b" />))).not.toContain("live.");
  });

  test("an active number is quiet: a tag, and no action to take", () => {
    const html = render(resources({ wabaId: "waba-a", status: "active", phones: 1 }));
    expect(html).toContain("active");
    expect(html).not.toContain("Re-check");
    // Colour and copy are spent on state that means something; waiting copy has
    // no business on a connected number.
    expect(text(html)).not.toContain("Waiting on Meta");
  });

  test("a pending number says what pending means", () => {
    const html = render(resources({ wabaId: "waba-a", status: "pending", phones: 1 }));
    const body = text(html);
    expect(body).toContain("Waiting on Meta");
    expect(body).toContain("subscribing it to its Meta webhooks");
    // And it says the wait is not the operator's to babysit.
    expect(body).toContain("keeps retrying on its own");
  });

  test("a pending number offers the re-check that can change it", () => {
    const html = render(resources({ wabaId: "waba-a", status: "pending", phones: 1 }));
    expect(html).toContain("Re-check");
    expect(html).toContain('aria-label="Re-check +34 600 000 000"');
  });

  test("a failed number can be re-checked too, and an active one cannot", () => {
    const html = render(
      resources(
        { wabaId: "waba-failed", status: "failed", phones: 1 },
        { wabaId: "waba-ok", status: "active", phones: 1 },
      ),
    );
    expect(html.match(/Re-check\b/g) ?? []).toHaveLength(2); // aria-label + button text
    // The active row holds the column's rhythm with a muted em-dash.
    expect(html).toContain('<span class="text-muted-foreground">—</span>');
  });

  test("the waiting note counts rows, not accounts", () => {
    const html = render(resources({ wabaId: "waba-a", status: "pending", phones: 2 }));
    expect(text(html)).toContain("2 numbers are registered");
  });

  test("the live region is mounted before it has anything to announce", () => {
    // An element that appears with its message is not reliably announced; one
    // that fills up is.
    const html = render(resources({ wabaId: "waba-a", status: "pending", phones: 1 }));
    expect(html).toContain('aria-live="polite"');
  });

  test("the table stays square and keeps its machine-voice headers", () => {
    const html = render(resources({ wabaId: "waba-a", status: "pending", phones: 1 }));
    const stripped = html
      .replace(/rounded-none/g, "")
      .replace(/rounded-\([^)]*\)/g, "")
      .replace(/rounded-\[[^\]]*\]/g, "");
    expect(stripped).not.toMatch(/rounded-/);
    expect(html).toContain("tracking-wider");
    expect(text(html)).toContain("Next step");
  });

  /**
   * The coexistence correction (eccos-vss, item 3). Eccos asked Meta for a
   * WhatsApp Business app onboarding and Meta reports it did not perform one,
   * so the once-only contacts and history syncs were deliberately never
   * requested. The number works — it must not read as broken — but nobody
   * should be left waiting for chat history that is not coming.
   */
  test("a number Meta says is not a coexistence number says so, without alarming", () => {
    const html = render(
      resources({
        wabaId: "waba-a",
        status: "active",
        phones: 1,
        coexistence: "not_coexistence",
      }),
    );
    const body = text(html);
    expect(body).toContain("No WhatsApp Business app history");
    expect(body).toContain("were not synchronised and will not be");
    // Informational, not a failure: the row keeps its active tag and offers no
    // re-check, because there is nothing a re-check could change.
    expect(body).not.toContain("failed");
  });

  test("the note counts numbers and stays away from healthy ones", () => {
    const clean = text(render(resources({ wabaId: "waba-a", status: "active", phones: 2 })));
    expect(clean).not.toContain("No WhatsApp Business app history");

    const affected = text(
      render({
        ...resources({
          wabaId: "waba-a",
          status: "active",
          phones: 2,
          coexistence: "not_coexistence",
        }),
      }),
    );
    expect(affected).toContain("2 numbers were connected");
  });

  test("a sync Meta refused says what was not imported and what the customer keeps, without operator wording", () => {
    const state = resources({ wabaId: "waba-a", status: "active", phones: 1, coexistence: "unavailable" });
    const coexistence = state.wabas[0]!.coexistence;
    coexistence.contactsRequestId =
      "unavailable:not_permitted|Meta #10: (#10) Application does not have permission for this action";
    coexistence.historyRequestId = "unavailable:history_sharing_off";
    coexistence.error =
      "contacts sync unavailable: Meta refused it with a permission error (Meta #10: (#10) Application does not have permission for this action). The number is connected without that data";
    const body = text(renderToStaticMarkup(<NumbersTable resources={state} supportEmail="help@example.com" />));
    expect(body).toContain("Some WhatsApp Business app data was not imported");
    expect(body).toContain(
      "Your WhatsApp Business app contacts were not imported: Meta refused the import for this number. They are still in the app on your phone.",
    );
    expect(body).toContain(
      "chat history was not imported: history sharing was off in the app when the number was connected. Your past chats stay in the app on your phone, and Conversations shows messages from now on.",
    );
    // Meta said no and the number works: there is nothing for support to do.
    expect(body).not.toContain("Eccos support");
    expect(body).not.toContain("#10");
    expect(body).not.toContain("Cloud API number");
    expect(body).not.toContain("offboard");
    expect(text(render(resources({ wabaId: "waba-a", status: "active", phones: 1, coexistence: "initiated" })))).not.toContain(
      "was not imported",
    );
  });

  test("an already-used sync says it cannot be repeated by the customer", () => {
    const state = resources({ wabaId: "waba-a", status: "active", phones: 1, coexistence: "unavailable" });
    state.wabas[0]!.coexistence.historyRequestId = "unavailable:already_synced";
    const body = text(render(state));
    expect(body).toContain("chat history was not imported: Meta allows that import once per number");
    expect(body).toContain("contact Eccos support");
    // The address is the deployment's; a self-host that sets none gets the sentence unlinked.
    expect(renderToStaticMarkup(<NumbersTable resources={state} supportEmail="help@example.com" />)).toContain(
      'href="mailto:help@example.com"',
    );
    expect(render(state)).not.toContain("mailto:");
  });

  test("a permission refusal an operator settled reads like Meta's refusal", () => {
    const state = resources({ wabaId: "waba-a", status: "active", phones: 1, coexistence: "unavailable" });
    state.wabas[0]!.coexistence.contactsRequestId = "unavailable:not_permitted";
    expect(text(render(state))).toContain("contacts were not imported: Meta refused the import for this number.");
  });

  test("a failed WABA never claims the number works, and equal reasons show once", () => {
    const failed = resources({ wabaId: "waba-a", status: "failed", phones: 1, coexistence: "unavailable" });
    expect(text(render(failed))).not.toContain("was not imported");

    const two = resources(
      { wabaId: "waba-a", status: "active", phones: 1, coexistence: "unavailable" },
      { wabaId: "waba-b", status: "active", phones: 1, coexistence: "unavailable" },
    );
    for (const waba of two.wabas) waba.coexistence.contactsRequestId = "unavailable:not_permitted";
    expect(text(render(two)).split("contacts were not imported")).toHaveLength(2);
  });

  test("an unconfirmed sync on a failed WABA is told plainly, with no operator wording", () => {
    const state = resources({ wabaId: "waba-a", status: "failed", phones: 1, coexistence: "unconfirmed" });
    state.wabas[0]!.provisioningError =
      "coexistence sync was issued but not confirmed by Meta and cannot be safely retried (each sync is allowed once); offboard this customer and onboard it again";
    const body = text(render(state));
    expect(body).toContain("Connection failed");
    expect(body).toContain("+34 600 000 000");
    expect(body).toContain(
      "This number is not connected yet: Eccos asked Meta to import your WhatsApp Business app contacts and chat history and could not confirm that Meta started it.",
    );
    expect(body).toContain("Your app keeps working on your phone.");
    expect(body).toContain("Contact Eccos support to finish the connection");
    expect(body).toContain("do not connect the number again, here or in another workspace");
    expect(body).not.toContain("offboard");
    expect(body).not.toContain("works normally");
  });

  test("an expired history window on a failed WABA is told plainly", () => {
    const body = text(render(resources({ wabaId: "waba-a", status: "failed", phones: 1, coexistence: "expired" })));
    expect(body).toContain("the 24-hour window to import your WhatsApp Business app chat history ran out");
    expect(body).not.toContain("offboard");
  });

  test("a failed WABA with a sync already requested never says to connect again", () => {
    const pending = resources({ wabaId: "waba-a", status: "failed", phones: 1, coexistence: "pending" });
    Object.assign(pending.wabas[0]!.coexistence, {
      contactsStartedAt: 1,
      contactsRequestId: "accepted",
      historyStartedAt: 2,
    });
    const settled = resources({ wabaId: "waba-b", status: "failed", phones: 1, coexistence: "unavailable" });
    Object.assign(settled.wabas[0]!.coexistence, {
      contactsStartedAt: 1,
      contactsRequestId: "unavailable:not_permitted",
    });
    const historyOnly = resources({ wabaId: "waba-c", status: "failed", phones: 1, coexistence: "pending" });
    Object.assign(historyOnly.wabas[0]!.coexistence, { historyStartedAt: 2 });
    for (const state of [pending, settled, historyOnly]) {
      const body = text(render(state));
      expect(body).toContain("Contact Eccos support");
      expect(body).not.toContain("Connect it again");
    }
  });

  test("an unconfirmed sync names only the sync in doubt, and a numberless account is not a number", () => {
    const state = resources({ wabaId: "waba-a", status: "failed", phones: 0, coexistence: "unconfirmed" });
    Object.assign(state.wabas[0]!.coexistence, {
      contactsStartedAt: 1,
      contactsRequestId: "accepted",
      historyStartedAt: 2,
    });
    const body = text(render(state));
    expect(body).toContain("This account is not connected");
    expect(body).toContain("import your WhatsApp Business app chat history and could not confirm that Meta started it");
    expect(body).not.toContain("contacts and chat history");
  });

  test("a failed WABA with no sync requested is told to connect again", () => {
    const body = text(render(resources({ wabaId: "waba-a", status: "failed", phones: 1 })));
    expect(body).toContain("This number is not connected yet");
    expect(body).toContain("Connect it again");
  });

  test("the re-check notice does not promise retries once the WABA failed", () => {
    expect(recheckNotice("failed")).toContain("See Connection failed above");
    expect(recheckNotice("failed")).not.toContain("keep retrying");
    expect(recheckNotice("pending")).toContain("keep retrying");
  });

  test("unavailable lines name the number when the account has several", () => {
    const two = resources(
      { wabaId: "waba-a", status: "active", phones: 1, coexistence: "unavailable" },
      { wabaId: "waba-b", status: "active", phones: 1, coexistence: "unavailable" },
    );
    two.wabas[0]!.coexistence.contactsRequestId = "unavailable:not_permitted";
    two.wabas[1]!.coexistence.historyRequestId = "unavailable:history_sharing_off";
    expect(text(render(two))).toContain("+34 600 000 000: Your WhatsApp Business app contacts were not imported");
  });

  test("a coexistence note never claims a failed number works", () => {
    const body = text(render(resources({ wabaId: "waba-a", status: "failed", phones: 1, coexistence: "not_coexistence" })));
    expect(body).not.toContain("works normally");
  });

  test("a coexistence number that synchronised normally shows no note", () => {
    const html = text(
      render(resources({ wabaId: "waba-a", status: "active", phones: 1, coexistence: "initiated" })),
    );
    expect(html).not.toContain("No WhatsApp Business app history");
  });

  /**
   * Embedded Signup v4 can complete with no phone number. The table is built
   * from numbers, so a WABA without one renders no rows — it would be connected
   * and completely invisible without a note of its own.
   */
  test("a connected account with no number is visible instead of silently absent", () => {
    const html = text(render(resources({ wabaId: "waba-a", status: "pending", phones: 0 })));
    expect(html).toContain("Waiting on a phone number");
    expect(html).toContain("nothing needs reconnecting");
  });

  test("the waiting note carries the action that ends the wait", () => {
    // "On its own" means the five-minute cron. An operator who has just added
    // the number in WhatsApp Manager should not have to sit through it — the
    // same reconciler the row-level Re-check runs also adopts newly-appeared
    // phones, and the note is the only place it can be offered, because a
    // phoneless WABA produces no row to hang a button on.
    const html = render(resources({ wabaId: "waba-a", status: "pending", phones: 0 }));
    expect(text(html)).toContain("Check now");
    expect(html).toContain('aria-label="Check waba-a for a phone number now"');
  });

  test("the note stays away from accounts that do have numbers", () => {
    const html = text(render(resources({ wabaId: "waba-a", status: "active", phones: 1 })));
    expect(html).not.toContain("Waiting on a phone number");
  });

  /**
   * The two zero-phone states say opposite things, and both are invisible in
   * the table itself because rows come from phone numbers. Waiting resolves on
   * its own; failed does not.
   */
  test("a failed account with no number is not told to sit and wait", () => {
    const html = text(render(resources({ wabaId: "waba-a", status: "failed", phones: 0 })));
    expect(html).toContain("Connection failed");
    expect(html).toContain("Eccos could not finish the setup");
    expect(html).not.toContain("subscribed_apps");
    // The waiting note would be a lie here: nothing is coming.
    expect(html).not.toContain("Waiting on a phone number");
  });

  test("waiting and failed accounts are counted separately", () => {
    const html = text(
      render(
        resources(
          { wabaId: "waba-waiting", status: "pending", phones: 0 },
          { wabaId: "waba-broken", status: "failed", phones: 0 },
        ),
      ),
    );
    expect(html).toContain("One WhatsApp Business account is connected but has no business phone number yet");
    expect(html).toContain("Connection failed");
    expect(html).toContain("waba-broken");
  });

  test("a disconnected number says why and since when, and offers reconnect and remove", () => {
    const state = resources({ wabaId: "waba-gone", status: "disconnected", phones: 1 });
    const html = renderToStaticMarkup(<NumbersTable resources={state} canRemove onReconnect={() => undefined} />);
    const body = text(html);
    expect(html).toContain("disconnected");
    expect(body).toContain("Disconnected from Meta");
    expect(body).toContain("Eccos was removed as a partner of this WhatsApp Business account in Meta.");
    expect(body).toContain("Since 20 Nov 2026, 09:30.");
    expect(body).toContain("Reconnect");
    expect(html).toContain('aria-label="Remove +34 600 000 000"');
    // Not a phone-less account waiting on a number; a member without the menu still gets Re-check.
    expect(body).not.toContain("Waiting on a phone number");
    expect(render(state)).toContain('aria-label="Re-check +34 600 000 000"');
  });

  test("a member who may not remove sees the reason without the actions", () => {
    const html = render(resources({ wabaId: "waba-gone", status: "disconnected", phones: 0 }));
    expect(text(html)).toContain("Disconnected from Meta");
    expect(html).not.toContain("<button");
  });

  test("an owner or admin gets one kebab per row instead of the bare re-check", () => {
    const state = resources({ wabaId: "waba-a", status: "active", phones: 1 });
    const html = renderToStaticMarkup(<NumbersTable resources={state} canRemove />);
    expect(html).toContain('aria-label="Actions for +34 600 000 000"');
    expect(html).not.toContain('<span class="text-muted-foreground">—</span>');
  });
});

describe("NumbersTable: what each number has proven", () => {
  const row = (send: Partial<WabaCapabilities["send"]>) =>
    renderToStaticMarkup(
      <NumbersTable resources={resources({ wabaId: "waba-a", status: "active", phones: 1, send })} onTest={() => {}} />,
    );

  test("only a verified number reads Active, with nothing to do", () => {
    const html = row({});
    expect(html).toContain(">active<");
    expect(html).toContain("bg-(--tag-live-bg)");
    expect(text(html)).not.toContain("Test sending");
    expect(text(html)).toContain("Receive : verified Send : verified No history to import");
  });

  test("an unverified number is neutral and offers Test sending", () => {
    const html = row({ status: "unverified", changedAt: null });
    expect(html).toContain(">sending not verified<");
    expect(html).toContain("bg-(--tag-soon-bg)");
    expect(html).not.toContain("bg-warning/12");
    expect(text(html)).toContain("Test sending");
    expect(text(html)).not.toContain("#10");
  });

  test("a suspect number turns amber with the #10 hint", () => {
    const html = row({ status: "unverified", suspect: true });
    expect(html).toContain("bg-warning/12");
    expect(text(html)).toContain("Meta refused the history import (#10). Test sending before relying on it.");
  });

  test("a blocked number is red, names Meta's reason, and offers the fix", () => {
    const credit = row({ status: "blocked", blockCode: "2593184" });
    expect(credit).toContain(">send blocked<");
    expect(credit).toContain("bg-destructive/12");
    expect(text(credit)).toContain("A previous provider&#x27;s credit line is still attached in Meta. (#2593184)");
    expect(text(credit)).toContain("How to fix");
    expect(text(row({ status: "blocked", blockCode: "131042" }))).toContain("payment method");
    expect(text(row({ status: "blocked", blockCode: "368" }))).toContain("Meta restricted this WhatsApp account.");
  });

  test("a member who may not send gets no Test sending", () => {
    const state = resources({ wabaId: "waba-a", status: "active", phones: 1, send: { status: "unverified" } });
    expect(text(render(state))).not.toContain("Test sending");
  });
});

describe("in the console's language", () => {
  test("a Spanish console renders the table, its tags and its notes in Spanish", () => {
    const state = resources(
      { wabaId: "waba-a", status: "active", phones: 1, send: { status: "unverified" } },
      { wabaId: "waba-b", status: "pending", phones: 1 },
    );
    const html = text(
      renderToStaticMarkup(
        <LocaleProvider initial="es">
          <NumbersTable resources={state} nextWabaId="waba-a" onTest={() => {}} />
        </LocaleProvider>,
      ),
    );
    expect(html).toContain("Número");
    expect(html).toContain("Probar envío");
    for (const english of ["Next step", "Waiting on Meta", "Test sending", "This number is live", "Re-check"]) {
      expect(html).not.toContain(english);
    }
  });
});
