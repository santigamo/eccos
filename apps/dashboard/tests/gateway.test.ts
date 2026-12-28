import { HEALTH_DATA_LIMIT } from "@eccos/gateway-contract/health-data";
import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { selectWaba } from "@eccos/gateway-contract/select-waba";
import { UnauthorizedError } from "../src/auth/session";

/**
 * Server/data-layer coverage for every operator view (finding F11: the
 * product-UI gate had zero automated verification beyond the isolated Access
 * unit test).
 *
 * `src/server/gateway.ts` does two things that make it impossible to import
 * directly under a plain `bun test` process:
 *
 *  1. `import { env } from "cloudflare:workers"` — a virtual module that only
 *     exists inside the Cloudflare Workers runtime (workerd) or under
 *     `@cloudflare/vitest-pool-workers`. Plain Bun has no such module.
 *  2. `import { createServerFn } from "@tanstack/react-start"` — whose real
 *     implementation resolves package.json `exports` conditions
 *     (`@tanstack/router-core/isServer` etc.) that are only satisfied by the
 *     Vite build. Under plain `bun run`/`bun test` (no Vite resolver) this
 *     throws `Cannot find module '@tanstack/router-core/isServer'` at import
 *     time — confirmed by hand before writing this file.
 *
 * Both are mocked here, via `bun:test`'s built-in `mock.module`, BEFORE
 * dynamically importing the real `src/server/gateway.ts`. `mock.module`
 * intercepts the module specifier at resolution time, so the real
 * `cloudflare:workers` / `@tanstack/react-start` packages are never touched —
 * only the module *under test* (`../src/server/gateway`) is real. This adds
 * zero new dependencies (no jsdom, no test-only Workers runtime, no
 * `vitest-pool-workers` in this Bun-run suite) and still exercises the actual
 * `withGateway` reachable / unreachable / thrown-error logic that every view
 * depends on for its graceful "Gateway unreachable" state.
 *
 * The runtime shims come from `./helpers/server-fn-mocks`, which every test in
 * this suite shares. That fake DOES run `.validator()`, so the assertions here
 * exercise the same input path production does. It is shared rather than
 * declared inline because bun bakes a src module's top-level
 * `createServerFn(...)` chains from whichever fake is live the first time that
 * module evaluates — which file that is depends on bun's directory-walk order —
 * so eight copies that disagreed made this suite pass alone and fail in a full
 * run. The helper's header carries the full mechanism.
 */

/** When set, every `getRequest()` returns this one Request (production behaviour). */
let pinnedRequest: Request | null = null;
let gatewayBinding: Record<string, (...args: unknown[]) => unknown> | undefined;
const workerEnv: {
  BETTER_AUTH_URL?: string;
  SUPPORT_EMAIL?: string;
  DB?: unknown;
  readonly GATEWAY?: typeof gatewayBinding;
} = {
  get GATEWAY() {
    return bridgeLegacyMocks(gatewayBinding);
  },
};

type Binding = NonNullable<typeof gatewayBinding>;

/**
 * The server functions talk to the gateway through the organization-scoped
 * `read*` methods. Most fixtures below still describe the gateway with the
 * account-scoped methods (link / resources / getStatus ...), so this derives
 * the new surface from them (selection via the shared `selectWaba`, exactly as
 * the gateway does); a fixture that defines a new method wins.
 */
function bridgeLegacyMocks(binding: typeof gatewayBinding): typeof gatewayBinding {
  if (!binding) return binding;
  const b = binding;
  type Org = { organizationId: string; wabaId?: string; rejectUnknown?: boolean; mode?: "active" | "any" };
  const context = async (organizationId: unknown) => {
    let link = (await b.getOrganizationAccountLink!(organizationId)) as
      | { accountId: string; status: string }
      | null;
    if (!link) {
      const ensured = (await b.ensureOrganizationAccount!(organizationId)) as { accountId: string };
      link = { accountId: ensured.accountId, status: "active" };
    }
    if (link.status !== "active") throw new Error("This organization is not linked to an Eccos account");
    const resources = (await b.listAccountResources!(link.accountId)) as {
      account: unknown;
      wabas: Parameters<typeof selectWaba>[1];
    };
    if (!resources.account) throw new Error(`Account "${link.accountId}" is not configured`);
    return { accountId: link.accountId, resources };
  };
  const scoped = async (org: Org) => {
    const { accountId, resources } = await context(org.organizationId);
    const waba = selectWaba(accountId, resources.wabas, org.wabaId, org.rejectUnknown, org.mode);
    return { accountId, wabaId: waba.wabaId, waba, scope: { accountId, wabaId: waba.wabaId, resources } };
  };
  const read =
    (name: string) =>
    async (org: Org, opts?: object) => {
      const { accountId, wabaId, scope } = await scoped(org);
      return { scope, data: await b[name]!({ ...opts, wabaId }, accountId) };
    };
  const wabaLevel = (name: string) => async (org: Org) => {
    const { accountId, wabaId, scope } = await scoped(org);
    return { scope, data: await b[name]!(wabaId, accountId) };
  };
  const derived: Binding = {
    resolveOrganizationScope: (organizationId: unknown) => context(organizationId),
    readStatus: wabaLevel("getStatus"),
    readSubscriberConfig: wabaLevel("getSubscriberConfig"),
    readInbound: read("listInbound"),
    readOutbound: read("listOutbound"),
    readDeliveries: read("listDeliveries"),
    readConversations: read("listConversations"),
    readConversation: read("getConversation"),
    readThreadView: read("getThreadView"),
    readDashboardState: async (org: Org) => {
      const { accountId, resources } = await context(org.organizationId);
      if (resources.wabas.every((waba) => waba.status !== "active")) {
        return { accountId, resources, status: null };
      }
      return { accountId, resources, status: await wabaLevel("getStatus")(org) };
    },
  };
  return { ...derived, ...b };
}

workerEnv.BETTER_AUTH_URL = "http://localhost:3000";

// Mutable fake session for the auth layer. `null` = unauthenticated (the
// default): server functions must fail closed. A test that exercises the
// authenticated path sets `fakeSessionHeaders` to a Headers object with a
// (notional) session cookie; the mocked auth API accepts it as a member with
// every gateway permission and links the org to the fixture account.
let fakeSessionHeaders: Headers | null = null;
let fakeMemberships: { id: string; name?: string }[] = [{ id: "org-fixture" }];
/** Gateway actions the fake role does NOT hold, to drive the forbidden path. */
let fakeDeniedActions = new Set<string>();
/** The fake member's role string; null reads it off `fakeDeniedActions`. */
let fakeRole: string | null = null;
/** Why the fake session fails step-up, or null when it passes. */
let fakeStepUpRefusal: "reauth-required" | null = null;


const ORG_ID = "org-fixture";
    // Mock the auth seam (not the real session/tenant modules, which other test
    // files exercise) so the data-plane tests do not spin up Better Auth. The
    // seam receives (auth, request) — both ignored under the mock.
    // Capture the REAL tenant module through a query-string specifier (a distinct
// module id the mock registry below does not intercept) so its exports can be
// re-published from the sync mock factory. This lets gateway.ts receive the
// mocked resolveMemberships while permissions.test.ts (same bun process) keeps
// working against the real requirePermission/verifyMembership/ForbiddenError.
const { isStepUpRow, STEP_UP_ROWS } = await import("../src/auth/step-up");
type Grant = Parameters<typeof isStepUpRow>[0];
const { GATEWAY_ACTIONS } = await import("../src/auth/permissions");
const { roleAllows } = await import("../src/auth/identity");
const realTenant = await import("../src/auth/tenant?real-module");
const realServerAuth = await import("../src/auth/server-auth?real-module");

// Bun cannot unregister a `mock.module`, and re-registering the real module
// later does not replace it. So the fakes below are scoped to THIS file by
// construction: once its tests finish they delegate to the real modules, and a
// later file (`tests/workspace-select.test.ts` in CI's Linux order) gets real
// auth no matter which order bun walks the directory in.
let fakesActive = true;
afterAll(() => {
  fakesActive = false;
});

mock.module("../src/auth/tenant", () => ({
  ...realTenant,
  resolveMemberships: (...args: Parameters<typeof realTenant.resolveMemberships>) =>
    fakesActive ? Promise.resolve(fakeMemberships) : realTenant.resolveMemberships(...args),
  memberRole: (...args: Parameters<typeof realTenant.memberRole>) =>
    fakesActive ? Promise.resolve(fakeRole ?? (fakeDeniedActions.has("administer") ? "operator" : "owner")) : realTenant.memberRole(...args),
}));

// The seam throws the SAME typed errors the real guards do — the boundary in
// gateway.ts classifies by the error's type, so a mock that threw a bare Error
// would silently exercise the wrong branch (eccos-k5a). `ForbiddenError` comes
// from `realTenant` because that is the very class the mocked `../auth/tenant`
// re-publishes, and therefore the one gateway.ts holds.
const { ForbiddenError } = realTenant;
// This registration outlives the file (see `fakesActive` above), so every fake
// falls through to the real module once this file's tests are done.
const fakeServerAuth = {
  UnauthorizedError,
  // Mirrors the real requirePermission's fail-closed ladder: no session,
  // no membership, ambiguous membership, then the capability check.
  // A step-up row resolves to its role action first, exactly as the real seam does.
  requireGatewayPermission: async (_auth: unknown, _request: Request, grant: Grant) => {
    const action = isStepUpRow(grant) ? STEP_UP_ROWS[grant] : grant;
    if (!fakeSessionHeaders) throw new UnauthorizedError();
    if (fakeMemberships.length === 0) {
      throw new ForbiddenError(
        "no organization membership — create or join an organization first",
        "no-organization",
      );
    }
    if (fakeMemberships.length > 1) {
      throw new ForbiddenError("select an organization", "select-organization");
    }
    if (fakeDeniedActions.has(action)) {
      throw new ForbiddenError(
        `missing "${action}" permission in this organization`,
        "missing-permission",
      );
    }
    if (isStepUpRow(grant) && fakeStepUpRefusal) {
      throw new ForbiddenError("step-up required", fakeStepUpRefusal);
    }
    return ORG_ID;
  },
  resolveMemberships: async () => fakeMemberships,
  requireAuthContext: async (_auth: unknown, _request: Request) => {
    if (!fakeSessionHeaders) throw new UnauthorizedError();
    return { session: { userId: "user-1", email: "op@corp.test", emailVerified: true, name: "Op", sessionId: "sess-1", activeOrganizationId: null } };
  },
};
mock.module("../src/auth/server-auth", () => ({
  ...realServerAuth,
  requireGatewayPermission: (...args: Parameters<typeof realServerAuth.requireGatewayPermission>) =>
    fakesActive ? fakeServerAuth.requireGatewayPermission(...args) : realServerAuth.requireGatewayPermission(...args),
  resolveMemberships: (...args: Parameters<typeof realTenant.resolveMemberships>) =>
    fakesActive ? fakeServerAuth.resolveMemberships() : realTenant.resolveMemberships(...args),
  requireAuthContext: (...args: Parameters<typeof realServerAuth.requireAuthContext>) =>
    fakesActive ? fakeServerAuth.requireAuthContext(...args) : realServerAuth.requireAuthContext(...args),
}));

installServerFnMocks({
  env: workerEnv,
  // The server-function request carries the current fake session's headers
  // (or none). Read at call time, so this stays correct per test.
  getRequest: () => {
    if (pinnedRequest) return pinnedRequest;
    const headers = new Headers();
    if (fakeSessionHeaders) {
      for (const [k, v] of fakeSessionHeaders.entries()) headers.set(k, v);
    }
    return new Request("http://localhost:3000/", { headers });
  },
});

const {
  getGatewayStatus,
  getDashboardOverview,
  getDashboardState,
  getAccountResources,
  startConnect,
  listDeliveries,
  listInbound,
  listOutbound,
  listTemplates,
  retryDelivery,
  retryFailedDeliveries,
  validateRetryFailedInput,
  getSubscriberConfig,
  setSubscriberConfig,
  setAccountHistory,
  setAccountNotices,
  setAccountWebhook,
  getPlatform,
  setPlatformReturnOrigin,
  replayHeldEvents,
  startCheckout,
  openPortal,
  validateReturnOriginInput,
  hasForwardingTarget,
  hasAccountWebhook,
  getDeployment,
  resubscribe,
  recheckNumber,
  removeNumber,
  sendTemplateTest,
  sendText,
  sendReaction,
  validateSendReactionInput,
  validateSendTextInput,
  canSendMessages,
  validateSendTestInput,
  createTemplate,
  editTemplate,
  deleteTemplate,
  uploadHeaderMedia,
  uploadTemplateSample,
  validateCreateTemplateInput,
  validateDeleteTemplateInput,
  validateEditTemplateInput,
  connectWithToken,
  exchangeConnectCode,
  openConnectLink,
  validateTokenConnectInput,
  listApiKeys,
  issueApiKey,
  revokeApiKey,
  validateIssueKeyInput,
  validateRevokeKeyInput,
  getConversationRetention,
  setConversationRetention,
  validateRetentionInput,
  getStorageMode,
  previewStorageMode,
  setStorageMode,
  validateStorageModeInput,
  getHealthData,
  setHealthData,
  validateHealthDataInput,
  getMembersWithoutTwoFactor,
  listConversations,
  getConversation,
  getThreadView,
  validateConversationListInput,
  validateConversationInput,
  validateMarkConversationInput,
  markConversation,
  listBroadcasts,
  getBroadcast,
  cancelBroadcast,
  createBroadcast,
  listScheduled,
  cancelScheduled,
  scheduleSend,
  dismissProactiveAlert,
  recordConnectSessionEvent,
} = await import("../src/server/gateway");

afterEach(() => {
  gatewayBinding = undefined;
  pinnedRequest = null;
  fakeSessionHeaders = null;
  fakeMemberships = [{ id: "org-fixture" }];
  fakeDeniedActions = new Set();
  fakeRole = null;
  fakeStepUpRefusal = null;
});

/** The session's member holds exactly this role, with the real role matrix. */
function actAs(role: string): void {
  fakeRole = role;
  fakeDeniedActions = new Set(GATEWAY_ACTIONS.filter((action) => !roleAllows(role, action)));
}

const UNCONFIGURED_ERROR = "GATEWAY service binding is not configured";

/**
 * A transport / RPC failure, as the boundary reports it (eccos-k5a). Only this
 * class is allowed to blame the gateway, so every "unreachable" expectation
 * below asserts the class as well as the message.
 */
function unreachable(error: string) {
  return { ok: false, kind: "unreachable", error };
}

/**
 * One WABA as the contract declares it — `status` included.
 *
 * The fixtures used to omit `status` entirely, which quietly made every
 * status-aware assertion in this file vacuous: a WABA that is neither active
 * nor pending exists nowhere but here.
 */
function wabaFixture(
  accountId: string,
  wabaId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    accountId,
    wabaId,
    callbackUrl: null,
    createdAt: 1,
    provisionedAt: 1,
    status: "active",
    provisioningError: null,
    reference: null,
    phones: [],
    coexistence: {
      onboardingType: "standard",
      verifiedOnboardingType: "standard",
      status: "not_applicable",
      deadlineAt: null,
      contactsStartedAt: null,
      contactsRequestId: null,
      historyStartedAt: null,
      historyRequestId: null,
      error: null,
    },
    ...overrides,
  };
}

/** Account resources fixture with an owned WABA, for every account-scoped view. */
function resourcesFor(accountId: string) {
  return {
    account: { accountId, name: "Account A", createdAt: 1 },
    keys: [],
    wabas: [
      wabaFixture(accountId, "waba-a", {
        phones: [{ phoneNumberId: "phone-a", displayPhoneNumber: "+1" }],
      }),
    ],
    phones: [{ wabaId: "waba-a", phoneNumberId: "phone-a", displayPhoneNumber: "+1" }],
  };
}

function withResources(binding: typeof gatewayBinding, options: { accountId?: string } = {}) {
  const accountId = options.accountId ?? "account-a";
  fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
  gatewayBinding = {
    getOrganizationAccountLink: async (organizationId: string) =>
      organizationId === ORG_ID && fakeSessionHeaders ? { accountId, status: "active" } : null,
    ensureOrganizationAccount: async (organizationId: string) => {
      if (organizationId !== ORG_ID || !fakeSessionHeaders) {
        throw new Error("not a member of the requested organization");
      }
      return { accountId, status: "active" as const };
    },
    listAccountResources: async () => resourcesFor(accountId),
    // No forwarding target yet, unless a test says otherwise: writing one needs no step-up.
    getSubscriberConfig: async () => ({ url: null, hasSecret: false, source: null }),
    ...binding,
  };
}

describe("getGatewayStatus (Status view)", () => {
  test("reachable: returns the gateway's status payload", async () => {
    withResources({
      getStatus: async () => ({
        name: "eccos",
        version: "1.2.3",
        health: "healthy",
        connection: {
          wabaId: "waba-a",
          phoneNumberId: "phone-1",
          displayPhone: "+1 555",
          connectedAt: "2026-01-01T00:00:00.000Z",
        },
        counts: { inbound: 3, outbound: { sent: 2 }, deliveries: { delivered: 2 } },
      }),
    });
    const res = await getGatewayStatus();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.status.health).toBe("healthy");
      expect(res.status.connection.wabaId).toBe("waba-a");
    }
  });

  test("unreachable: missing GATEWAY binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    const res = await getGatewayStatus();
    expect(res).toEqual(unreachable(UNCONFIGURED_ERROR));
  });

  test("unreachable: RPC throw is caught and surfaced as { ok: false }", async () => {
    withResources({
      getStatus: async () => {
        throw new Error("Durable Object unreachable");
      },
    });
    const res = await getGatewayStatus();
    expect(res).toEqual(unreachable("Durable Object unreachable"));
  });

  test("account mode resolves an owned WABA and forwards the account context", async () => {
    const statusArgs: unknown[] = [];
    withResources({
      listAccountResources: async (accountId: string) => ({
        account: { accountId, name: "Account A", createdAt: 1 },
        keys: [],
        wabas: [
          wabaFixture(accountId, "waba-z"),
          wabaFixture(accountId, "waba-a", {
            phones: [{ phoneNumberId: "phone-a", displayPhoneNumber: "+1" }],
          }),
        ],
        phones: [{ wabaId: "waba-a", phoneNumberId: "phone-a", displayPhoneNumber: "+1" }],
      }),
      getStatus: async (...args: unknown[]) => {
        statusArgs.push(...args);
        return {
          name: "eccos",
          version: "1.2.3",
          health: "healthy",
          connection: { wabaId: "waba-a", phoneNumberId: "phone-a", displayPhone: "+1", connectedAt: null },
          counts: { inbound: 0, outbound: {}, deliveries: {} },
        };
      },
    });
    const overview = await getDashboardOverview();
    expect(overview.ok).toBe(true);
    if (overview.ok) {
      expect(overview.data.scope).toMatchObject({ accountId: "account-a", selectedWabaId: "waba-a" });
      expect(overview.data.scope.resources.wabas[1]?.wabaId).toBe("waba-z");
    }
    expect(statusArgs).toEqual(["waba-a", "account-a"]);
  });

  test("account mode accepts an owned WABA and falls back from an unowned one", async () => {
    const statusArgs: unknown[] = [];
    withResources({
      listAccountResources: async () => ({
        account: { accountId: "account-a", name: "Account A", createdAt: 1 },
        keys: [],
        wabas: [
          wabaFixture("account-a", "waba-a"),
          wabaFixture("account-a", "waba-b"),
        ],
        phones: [],
      }),
      getStatus: async (...args: unknown[]) => {
        statusArgs.push(...args);
        return {
          name: "eccos",
          version: "1.2.3",
          health: "healthy",
          connection: { wabaId: "waba-b", phoneNumberId: null, displayPhone: null, connectedAt: null },
          counts: { inbound: 0, outbound: {}, deliveries: {} },
        };
      },
    });

    const selected = await getDashboardOverview({ data: { wabaId: "waba-b" } });
    expect(selected.ok).toBe(true);
    expect(statusArgs).toEqual(["waba-b", "account-a"]);

    const foreign = await getDashboardOverview({ data: { wabaId: "waba-foreign" } });
    expect(foreign.ok).toBe(true);
    if (foreign.ok) {
      expect(foreign.data.scope.selectedWabaId).toBe("waba-a");
    }
    expect(statusArgs).toEqual(["waba-b", "account-a", "waba-a", "account-a"]);

    const mutation = await retryDelivery({ data: { id: 1, wabaId: "waba-foreign" } });
    expect(mutation).toEqual(unreachable('WABA "waba-foreign" is not owned by account "account-a"'));
  });

  test("fails closed when the account has no registered WABAs", async () => {
    fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
    gatewayBinding = {
      getOrganizationAccountLink: async () => ({ accountId: "account-a", status: "active" }),
      listAccountResources: async () => ({
        account: { accountId: "account-a", name: "Account A", createdAt: 1 },
        keys: [],
        wabas: [],
        phones: [],
      }),
    };
    const res = await getGatewayStatus();
    expect(res).toEqual(unreachable('Account "account-a" has no registered WABAs'));
  });
});

describe("session bootstrap (auth-aware state)", () => {
  test("unauthenticated requests fail closed before any RPC", async () => {
    let rpcTouched = false;
    gatewayBinding = {
      getOrganizationAccountLink: async () => {
        rpcTouched = true;
        return null;
      },
    };
    const result = await getDashboardState();
    // Classified as a lost session, NOT as a dead gateway: no RPC was tried.
    expect(result).toEqual({
      ok: false,
      kind: "unauthenticated",
      error: "authentication required",
    });
    expect(rpcTouched).toBe(false);
  });

  test("first-run: zero memberships returns no-organization without touching the gateway", async () => {
    fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
    fakeMemberships = [];
    let rpcTouched = false;
    gatewayBinding = {
      getOrganizationAccountLink: async () => {
        rpcTouched = true;
        return null;
      },
    };
    const result = await getDashboardState();
    expect(result).toEqual({ ok: true, data: { stage: "no-organization" } });
    expect(rpcTouched).toBe(false);
  });

  test("reports an account with no WABA as setup-ready", async () => {
    fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
    gatewayBinding = {
      getOrganizationAccountLink: async () => ({ accountId: "account-a", status: "active" }),
      listAccountResources: async () => ({
        account: { accountId: "account-a", name: "Account A", createdAt: 1 },
        keys: [],
        wabas: [],
        phones: [],
      }),
    };
    const result = await getDashboardState();
    expect(result).toEqual({
      ok: true,
      data: { stage: "account-ready", canAdminister: true, canOperate: true, role: "owner", resources: {
        account: { accountId: "account-a", name: "Account A", createdAt: 1 },
        keys: [], wabas: [], phones: [],
      } },
    });
    // A role that may not connect is told so by the state, which is what hides the controls.
    fakeDeniedActions = new Set(["administer", "erase"]);
    expect(await getDashboardState()).toMatchObject({
      ok: true,
      data: { canAdminister: false, canOperate: true, role: "operator" },
    });
  });

  test("an account whose only WABA is awaiting a phone number stays inside the app", async () => {
    // THE BUG THIS GUARDS. A WABA in the awaiting-a-phone limbo stays `pending`,
    // and resolving a scope for it throws — which the boundary classifies as
    // `unreachable`. The customer then met "Gateway unreachable" on every page
    // INCLUDING /numbers, the one page whose note explains exactly this state.
    // The console must never blame its own transport for a customer's missing
    // phone number.
    fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
    withResources({
      listAccountResources: async () => ({
        account: { accountId: "account-a", name: "Account A", createdAt: 1 },
        keys: [],
        wabas: [
          wabaFixture("account-a", "waba-a", {
            status: "pending",
            provisionedAt: null,
            provisioningError:
              "connected, but this WhatsApp Business account has no business phone number yet; add one in WhatsApp Manager and Eccos will pick it up",
          }),
        ],
        phones: [],
      }),
    });
    const result = await getDashboardState();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.stage).toBe("account-ready");
    if (result.data.stage !== "account-ready") return;
    // The resources travel with the stage, because /numbers renders the note
    // from them.
    expect(result.data.resources.wabas[0]?.status).toBe("pending");
  });

  test("one active and one pending WABA resolves to the active one", async () => {
    // Default selection used to be `wabas[0]` by id sort, so a pending WABA
    // sorting first broke a tenant that was working perfectly well.
    fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
    const statusArgs: unknown[] = [];
    withResources({
      listAccountResources: async () => ({
        account: { accountId: "account-a", name: "Account A", createdAt: 1 },
        keys: [],
        wabas: [
          wabaFixture("account-a", "waba-z", {
            phones: [{ phoneNumberId: "phone-z", displayPhoneNumber: "+1" }],
          }),
          wabaFixture("account-a", "waba-a", { status: "pending", provisionedAt: null }),
        ],
        phones: [{ wabaId: "waba-z", phoneNumberId: "phone-z", displayPhoneNumber: "+1" }],
      }),
      getStatus: async (...args: unknown[]) => {
        statusArgs.push(...args);
        return {
          name: "eccos",
          version: "1.2.3",
          health: "healthy",
          connection: { wabaId: "waba-z", phoneNumberId: "phone-z", displayPhone: "+1", connectedAt: null },
          counts: { inbound: 0, outbound: {}, deliveries: {} },
        };
      },
    });
    const result = await getDashboardState();
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.stage !== "ready") throw new Error("expected a ready stage");
    expect(result.data.scope.selectedWabaId).toBe("waba-z");
    expect(statusArgs).toEqual(["waba-z", "account-a"]);
  });

  test("starts Embedded Signup through the resolved account id", async () => {
    const calls: unknown[][] = [];
    withResources({
      startConnectForAccountId: async (...args: unknown[]) => {
        calls.push(args);
        return { url: "https://gateway.example/connect?state=one-time", state: "one-time", expiresAt: 2 };
      },
    });
    const result = await startConnect({ data: { organizationId: ORG_ID } });
    expect(result).toEqual({
      ok: true,
      data: {
        url: "https://gateway.example/connect?state=one-time",
        state: "one-time",
        expiresAt: 2,
      },
    });
    // eccos-5z9: the gateway owns Meta's callback, so it needs somewhere to send
    // the operator back to. The target is built from the request origin, which
    // the server entry has already narrowed to the canonical host — never from
    // anything the browser supplies.
    expect(calls).toEqual([["account-a", "http://localhost:3000/numbers"]]);
  });
});

// --- Deliveries view (routes/deliveries.tsx) ---

describe("listDeliveries / retryDelivery (Deliveries view)", () => {
  test("reachable: forwards filter options and returns rows", async () => {
    const receivedOpts: unknown[] = [];
    withResources({
      listDeliveries: async (opts: unknown) => {
        receivedOpts.push(opts);
        return [{ id: 1, status: "failed", attempts: 2, last_error: "timeout", next_attempt_at: 0, created_at: 0, payload: "{}" }];
      },
    });
    const res = await listDeliveries({ data: { status: "failed", before: 100 } });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data[0]?.status).toBe("failed");
    expect(receivedOpts).toEqual([{ status: "failed", before: 100, wabaId: "waba-a" }]);
  });

  test("unreachable: throw is surfaced as { ok: false }", async () => {
    withResources({
      listDeliveries: async () => {
        throw new Error("network error");
      },
    });
    const res = await listDeliveries({ data: undefined });
    expect(res).toEqual(unreachable("network error"));
  });

  test("retryDelivery reachable: requires and forwards the selected WABA scope", async () => {
    const retryArgs: unknown[] = [];
    withResources({
      retryDelivery: async (...args: unknown[]) => {
        retryArgs.push(...args);
        const id = args[0] as number;
        return { ok: true, previousStatus: id === 7 ? "failed" : null };
      },
    });
    const res = await retryDelivery({ data: { id: 7, wabaId: "waba-a" } });
    expect(res).toEqual({ ok: true, data: { ok: true, previousStatus: "failed" } });
    expect(retryArgs).toEqual([7, "waba-a", "account-a"]);
  });

  test("retryDelivery unreachable: missing binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    const res = await retryDelivery({ data: { id: 7, wabaId: "waba-a" } });
    expect(res).toEqual(unreachable(UNCONFIGURED_ERROR));
  });
});

/**
 * The bulk retry on the forwarding queue (`retryFailedDeliveries`): the per-row
 * Retry at window scale, so it is held to the per-row Retry's rules (`operate`,
 * a WABA the account owns, the account taken from the session) and to a
 * stricter one on input, since a window is a range an operator typed.
 */
describe("retryFailedDeliveries (bulk retry)", () => {
  const FROM = 1_760_000_000_000;
  const TO = FROM + 7 * 86_400_000;

  test("forwards the window, the resolved WABA and the session's account to the gateway", async () => {
    const calls: unknown[][] = [];
    withResources({
      retryFailedDeliveries: async (...args: unknown[]) => {
        calls.push(args);
        return { requeued: 790, skippedRedacted: 3 };
      },
    });
    const res = await retryFailedDeliveries({ data: { wabaId: "waba-a", from: FROM, to: TO } });
    expect(res).toEqual({ ok: true, data: { requeued: 790, skippedRedacted: 3 } });
    expect(calls).toEqual([[{ from: FROM, to: TO }, "waba-a", "account-a"]]);
  });

  test("a browser-supplied accountId never reaches the gateway", async () => {
    const calls: unknown[][] = [];
    withResources({
      retryFailedDeliveries: async (...args: unknown[]) => {
        calls.push(args);
        return { requeued: 1, skippedRedacted: 0 };
      },
    });
    await retryFailedDeliveries({
      data: { wabaId: "waba-a", from: FROM, to: TO, accountId: "account-evil" },
    });
    // Stripped by the validator, and the account is resolved from the session.
    expect(calls).toEqual([[{ from: FROM, to: TO }, "waba-a", "account-a"]]);
  });

  test("a WABA the account does not own is refused before the gateway is called", async () => {
    let called = false;
    withResources({
      retryFailedDeliveries: async () => {
        called = true;
        return { requeued: 0, skippedRedacted: 0 };
      },
    });
    const res = await retryFailedDeliveries({
      data: { wabaId: "waba-foreign", from: FROM, to: TO },
    });
    expect(res).toEqual(unreachable('WABA "waba-foreign" is not owned by account "account-a"'));
    expect(called).toBe(false);
  });

  test("a viewer cannot: the refusal is typed and the gateway is never touched", async () => {
    let called = false;
    withResources({
      retryFailedDeliveries: async () => {
        called = true;
        return { requeued: 1, skippedRedacted: 0 };
      },
    });
    // The viewer role: `view` and nothing else.
    fakeDeniedActions = new Set(["operate", "configure", "administer", "erase"]);
    const res = await retryFailedDeliveries({ data: { wabaId: "waba-a", from: FROM, to: TO } });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("operate is enough: an operator, who holds nothing above it, can", async () => {
    // The class is `operate`, the per-row Retry's. Denying everything above it
    // must change nothing, or the act has quietly moved up a role.
    withResources({
      retryFailedDeliveries: async () => ({ requeued: 2, skippedRedacted: 0 }),
    });
    fakeDeniedActions = new Set(["configure", "administer", "erase"]);
    const res = await retryFailedDeliveries({ data: { wabaId: "waba-a", from: FROM, to: TO } });
    expect(res).toEqual({ ok: true, data: { requeued: 2, skippedRedacted: 0 } });
  });

  test("fails closed without a session", async () => {
    let called = false;
    withResources({
      retryFailedDeliveries: async () => {
        called = true;
        return { requeued: 1, skippedRedacted: 0 };
      },
    });
    fakeSessionHeaders = null;
    const res = await retryFailedDeliveries({ data: { wabaId: "waba-a", from: FROM, to: TO } });
    expect(res).toMatchObject({ ok: false, kind: "unauthenticated" });
    expect(called).toBe(false);
  });

  test("a gateway fault comes back as the graceful error shape", async () => {
    withResources({
      retryFailedDeliveries: async () => {
        throw new Error("invalid retry window: from and to must be epoch ms with from <= to");
      },
    });
    const res = await retryFailedDeliveries({ data: { wabaId: "waba-a", from: FROM, to: TO } });
    expect(res).toEqual(
      unreachable("invalid retry window: from and to must be epoch ms with from <= to"),
    );
  });

  test("a missing binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    const res = await retryFailedDeliveries({ data: { wabaId: "waba-a", from: FROM, to: TO } });
    expect(res).toEqual(unreachable(UNCONFIGURED_ERROR));
  });

  test("the validator accepts a window, and from equal to to is one instant", () => {
    expect(validateRetryFailedInput({ wabaId: " waba-a ", from: FROM, to: TO })).toEqual({
      wabaId: "waba-a",
      from: FROM,
      to: TO,
    });
    expect(validateRetryFailedInput({ wabaId: "waba-a", from: FROM, to: FROM })).toEqual({
      wabaId: "waba-a",
      from: FROM,
      to: FROM,
    });
  });

  test("the validator refuses an inverted window", () => {
    expect(() => validateRetryFailedInput({ wabaId: "waba-a", from: TO, to: FROM })).toThrow(
      /from must not be after to/,
    );
  });

  test("the validator refuses anything that is not a finite whole number", () => {
    const bad = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5, "1760000000000", null];
    for (const value of bad) {
      expect(() => validateRetryFailedInput({ wabaId: "waba-a", from: value, to: TO })).toThrow(
        /from must be/,
      );
      expect(() => validateRetryFailedInput({ wabaId: "waba-a", from: FROM, to: value })).toThrow(
        /to must be/,
      );
    }
    expect(() => validateRetryFailedInput({ wabaId: "waba-a", to: TO })).toThrow(/from must be/);
    expect(() => validateRetryFailedInput({ wabaId: "waba-a", from: FROM })).toThrow(/to must be/);
  });

  test("the validator needs a WABA, and a well-formed one", () => {
    expect(() => validateRetryFailedInput({ from: FROM, to: TO })).toThrow(/wabaId is required/);
    expect(() => validateRetryFailedInput({ wabaId: "  ", from: FROM, to: TO })).toThrow(
      /wabaId is required/,
    );
    expect(() => validateRetryFailedInput({ wabaId: "waba a;", from: FROM, to: TO })).toThrow(
      /invalid wabaId/,
    );
    expect(() => validateRetryFailedInput(undefined)).toThrow(/invalid dashboard request/);
    expect(() => validateRetryFailedInput([FROM, TO])).toThrow(/invalid dashboard request/);
  });

  test("a refused request never reaches the gateway", () => {
    let called = false;
    withResources({
      retryFailedDeliveries: async () => {
        called = true;
        return { requeued: 0, skippedRedacted: 0 };
      },
    });
    // The server function runs the validator first, so a hand-built request
    // with an inverted window stops there, with a sentence rather than a
    // Durable Object error.
    expect(() =>
      retryFailedDeliveries({ data: { wabaId: "waba-a", from: TO, to: FROM } }),
    ).toThrow(/from must not be after to/);
    expect(called).toBe(false);
  });
});

// --- Events view (routes/events.tsx) ---

describe("listInbound (Events view)", () => {
  test("a number search reaches the gateway as digits, from 3; a BSUID of any length passes; a word does not", async () => {
    const args: unknown[] = [];
    withResources({
      listInbound: async (...received: unknown[]) => {
        args.push(...received);
        return [];
      },
    });
    await listInbound({ data: { to: "+34 600 111 222" } });
    expect(args[0]).toEqual({ to: "34600111222", wabaId: "waba-a" });
    const bsuid = `US.${"a".repeat(120)}`;
    await listInbound({ data: { to: bsuid } });
    expect(args[2]).toEqual({ to: bsuid, wabaId: "waba-a" });
    await listInbound({ data: { to: "0034 600 11" } });
    expect(args[4]).toEqual({ to: "3460011", wabaId: "waba-a" });
    await listInbound({ data: { to: "00002" } });
    expect(args[6]).toEqual({ to: "00002", wabaId: "waba-a" });
    expect(() => listInbound({ data: { to: "hola" } })).toThrow("to must be at least 3 digits");
    expect(() => listInbound({ data: { to: "34" } })).toThrow("to must be at least 3 digits");
  });

  test("reachable: returns inbound rows", async () => {
    withResources({
      listInbound: async () => [
        { id: 1, type: "message", transport_message_id: "wamid.1", message_id: null, payload: "{}", received_at: 0 },
      ],
    });
    const res = await listInbound();
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toHaveLength(1);
  });

  test("unreachable: throw is surfaced as { ok: false }", async () => {
    withResources({
      listInbound: async () => {
        throw new Error("boom");
      },
    });
    const res = await listInbound();
    expect(res).toEqual(unreachable("boom"));
  });
});

// --- Messages view (routes/messages.tsx) ---

describe("listOutbound (Messages view)", () => {
  test("the page size and the undelivered view reach the gateway; another outcome does not", async () => {
    const args: unknown[] = [];
    withResources({
      listOutbound: async (...received: unknown[]) => {
        args.push(...received);
        return [];
      },
    });
    await listOutbound({ data: { outcome: "undelivered", limit: 51, before: 9, to: "34600111222" } });
    expect(args[0]).toEqual({ outcome: "undelivered", limit: 51, before: 9, to: "34600111222", wabaId: "waba-a" });
    expect(() => listOutbound({ data: { outcome: "read" } as never })).toThrow("outcome must be undelivered");
  });

  test("reachable: returns outbound rows", async () => {
    withResources({
      listOutbound: async () => [
        { id: 1, transport_message_id: "wamid.1", recipient: "+1", request: "{}", status: "sent", error: null, created_at: 0 },
      ],
    });
    const res = await listOutbound();
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data[0]?.status).toBe("sent");
  });

  test("unreachable: missing binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    const res = await listOutbound();
    expect(res).toEqual(unreachable(UNCONFIGURED_ERROR));
  });
});

// --- Templates view (routes/templates.tsx) — has a second, inner ok/error layer ---

describe("listTemplates (Templates view)", () => {
  test("reachable + Meta fetch ok: returns the inner templates payload", async () => {
    withResources({
      listTemplates: async () => ({ ok: true, data: { data: [{ name: "hello_world", language: "en_US", status: "approved" }] } }),
    });
    const res = await listTemplates();
    expect(res.ok).toBe(true);
    if (res.ok && res.data.ok) {
      const inner = res.data.data as { data: Array<{ name: string }> };
      expect(inner.data[0]?.name).toBe("hello_world");
    }
  });

  test("reachable but Meta rejected: inner { ok: false } is preserved", async () => {
    withResources({
      listTemplates: async () => ({ ok: false, error: "Meta API error" }),
    });
    const res = await listTemplates();
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual({ ok: false, error: "Meta API error" });
  });

  test("unreachable: throw is surfaced as the outer { ok: false }", async () => {
    withResources({
      listTemplates: async () => {
        throw new Error("RPC unreachable");
      },
    });
    const res = await listTemplates();
    expect(res).toEqual(unreachable("RPC unreachable"));
  });

  test("a WABA still awaiting its phone number can still list its templates", async () => {
    // The deliberate asymmetry: a template list needs the WABA id and its
    // stored Meta token, nothing from the per-WABA data plane. The data plane
    // stays closed in the same state — asserted below — because there is
    // genuinely nothing there to read.
    const limbo = {
      listAccountResources: async () => ({
        account: { accountId: "account-a", name: "Account A", createdAt: 1 },
        keys: [],
        wabas: [wabaFixture("account-a", "waba-a", { status: "pending", provisionedAt: null })],
        phones: [],
      }),
    };
    let statusCalled = false;
    withResources({
      ...limbo,
      listTemplates: async () => ({ ok: true, data: { data: [] } }),
      getStatus: async () => {
        statusCalled = true;
        throw new Error("should never be reached");
      },
    });
    expect(await listTemplates()).toEqual({ ok: true, data: { ok: true, data: { data: [] } } });

    const status = await getGatewayStatus();
    expect(status).toEqual(unreachable('WABA "waba-a" is still provisioning'));
    expect(statusCalled).toBe(false);
  });
});

// --- Send test (routes/templates.tsx + components/templates/send-test-sheet.tsx) ---

describe("sendTemplateTest (Send test sheet)", () => {
  const SEND = {
    wabaId: "waba-a",
    phoneNumberId: "phone-a",
    to: "34600000011",
    templateName: "hello_world",
    languageCode: "en_US",
  };

  test("forwards the validated input and the resolved accountId to the binding", async () => {
    const calls: unknown[][] = [];
    withResources({
      sendTemplateTest: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, messageId: "wamid.SENT" };
      },
    });
    const res = await sendTemplateTest({
      data: { ...SEND, bodyParams: ["Ada"], buttonParams: [{ index: 0, text: "https://e.cc/t/T-4" }] },
    });
    expect(res).toEqual({ ok: true, data: { ok: true, messageId: "wamid.SENT" } });
    expect(calls).toEqual([
      [
        { ...SEND, bodyParams: ["Ada"], buttonParams: [{ index: 0, text: "https://e.cc/t/T-4" }] },
        "account-a",
      ],
    ]);
  });

  /**
   * TRIPWIRE for the shared server-fn fake. Do not delete; do not weaken.
   *
   * The invariant: the suite's `createServerFn` fake RUNS `.validator()`, so
   * this asserts normalization THROUGH the route rather than by calling the
   * validator directly. It fails if any earlier-evaluating test file ever bakes
   * `src/server/gateway.ts` with a fake that skips validation — which is
   * exactly the regression that once made this file pass alone and fail in a
   * full run. If it goes red, fix `./helpers/server-fn-mocks`, not this test.
   */
  test("the route itself normalizes the recipient (shared fake runs validators)", async () => {
    const calls: unknown[][] = [];
    withResources({
      sendTemplateTest: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, messageId: "wamid.SENT" };
      },
    });
    await sendTemplateTest({ data: { ...SEND, to: "+34 600-00-00-11" } });
    expect((calls[0]?.[0] as { to: string }).to).toBe("34600000011");
  });

  test("normalizes a human-typed recipient to digits before it leaves the console", () => {
    // Operators paste "+34 600-00-00-11". The Cloud API takes digits only, and
    // the normalization belongs on the server boundary rather than in the
    // sheet, because the boundary is the one that cannot be bypassed.
    expect(validateSendTestInput({ ...SEND, to: "+34 600-00-00-11" })).toEqual(SEND);
    expect(validateSendTestInput({ ...SEND, to: "(600) 000-011" }).to).toBe("600000011");
  });

  test("refuses everything the gateway must never be asked to send", () => {
    // The gateway re-checks these shapes and THROWS on them, so a regression
    // here would surface as a server error rather than a message an operator
    // can act on. Each case is a sentence the sheet can show instead.
    expect(() => validateSendTestInput({ ...SEND, to: "call-me" })).toThrow(/recipient/);
    expect(() => validateSendTestInput({ ...SEND, bodyParams: ["line one\nline two"] })).toThrow(
      /line breaks/,
    );
    expect(() => validateSendTestInput({ ...SEND, bodyParams: ["  "] })).toThrow(/needs a value/);
    // Button fills get the same server-side rules the body fills do.
    expect(() =>
      validateSendTestInput({ ...SEND, buttonParams: [{ index: 0, text: "a\nb" }] }),
    ).toThrow(/line breaks/);
    expect(() => validateSendTestInput({ ...SEND, buttonParams: [{ index: -1, text: "x" }] })).toThrow(
      /index/,
    );
    expect(() => validateSendTestInput({ ...SEND, buttonParams: [{ index: 0.5, text: "x" }] })).toThrow(
      /index/,
    );
    expect(() =>
      validateSendTestInput({ ...SEND, buttonParams: [{ index: "0", text: "x" }] }),
    ).toThrow(/index/);
    expect(() =>
      validateSendTestInput({
        ...SEND,
        buttonParams: Array.from({ length: 4 }, () => ({ index: 0, text: "x" })),
      }),
    ).toThrow(/button/);
    expect(() => validateSendTestInput({ ...SEND, templateName: "Hello World" })).toThrow(
      /template name/,
    );
    expect(() => validateSendTestInput({ ...SEND, languageCode: "english" })).toThrow(/language/);
    // A test send must never silently fall back to the account's first WABA or
    // its first number: which number the message leaves from IS the exercise.
    expect(() => validateSendTestInput({ ...SEND, wabaId: undefined })).toThrow(/wabaId/);
    expect(() => validateSendTestInput({ ...SEND, phoneNumberId: "" })).toThrow(/phoneNumberId/);
  });

  test("the media header link is https, and nothing else gets through", () => {
    // The link is handed to META, which dereferences it from its own network —
    // Eccos parses the string and never opens it, so there is no request here
    // to be talked into making. What the scheme check buys is the asset not
    // travelling in clear, and shapes Meta cannot fetch at all being refused
    // with a sentence instead of a Graph error.
    const media = { format: "image", link: "https://cdn.example.com/a.png" };
    expect(validateSendTestInput({ ...SEND, headerMedia: media })).toEqual({
      ...SEND,
      headerMedia: media,
    });
    // Trimmed, because a pasted URL carries whitespace.
    expect(
      validateSendTestInput({
        ...SEND,
        headerMedia: { format: "video", link: "  https://cdn.example.com/a.mp4  " },
      }).headerMedia,
    ).toEqual({ format: "video", link: "https://cdn.example.com/a.mp4" });

    expect(() =>
      validateSendTestInput({ ...SEND, headerMedia: { format: "image", link: "http://x/a.png" } }),
    ).toThrow(/https/);
    expect(() =>
      validateSendTestInput({
        ...SEND,
        headerMedia: { format: "image", link: "data:image/png;base64,AAAA" },
      }),
    ).toThrow(/https/);
    expect(() =>
      validateSendTestInput({ ...SEND, headerMedia: { format: "image", link: "/relative.png" } }),
    ).toThrow(/full URL/);
    // A URL carrying a username or password is one the operator did not mean
    // to hand to a third party's fetcher.
    expect(() =>
      validateSendTestInput({
        ...SEND,
        headerMedia: { format: "image", link: "https://user:pw@cdn.example.com/a.png" },
      }),
    ).toThrow(/credentials/);
    // The format set is CLOSED: it is what the gateway turns into a Meta
    // parameter type, so an unknown one would build a component by string
    // concatenation from operator input.
    expect(() =>
      validateSendTestInput({ ...SEND, headerMedia: { format: "sticker", link: "https://x/a" } }),
    ).toThrow(/image, video or document/);
    expect(() =>
      validateSendTestInput({ ...SEND, headerMedia: { format: "image", link: "" } }),
    ).toThrow(/media link/);
    expect(() =>
      validateSendTestInput({ ...SEND, headerMedia: "https://x/a.png" }),
    ).toThrow(/object/);
  });

  test("no media header means no headerMedia field at all", () => {
    // Meta answers 132000 for a header parameter on a template with no header
    // just as readily as for a missing one, so an absent field must stay absent
    // rather than become an empty object.
    expect("headerMedia" in validateSendTestInput(SEND)).toBe(false);
    expect("headerMedia" in validateSendTestInput({ ...SEND, headerMedia: null })).toBe(false);
  });

  test("requires operate: a role without it is refused and the binding is never touched", async () => {
    let called = false;
    withResources({
      sendTemplateTest: async () => {
        called = true;
        return { ok: true, messageId: "wamid.SENT" };
      },
    });
    fakeDeniedActions = new Set(["operate"]);
    const res = await sendTemplateTest({ data: SEND });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("fails closed without a session", async () => {
    let called = false;
    withResources({
      sendTemplateTest: async () => {
        called = true;
        return { ok: true, messageId: "wamid.SENT" };
      },
    });
    fakeSessionHeaders = null;
    const res = await sendTemplateTest({ data: SEND });
    expect(res).toMatchObject({ ok: false, kind: "unauthenticated" });
    expect(called).toBe(false);
  });

  test("a WABA the account does not own is refused before the send", async () => {
    // rejectUnknown: a test send must never silently fall back to the account's
    // first WABA — which number the message leaves from IS the exercise.
    let called = false;
    withResources({
      sendTemplateTest: async () => {
        called = true;
        return { ok: true, messageId: "wamid.SENT" };
      },
    });
    const res = await sendTemplateTest({ data: { ...SEND, wabaId: "waba-foreign" } });
    expect(res).toMatchObject({ ok: false, kind: "unreachable" });
    expect(called).toBe(false);
  });

  test("a refused send comes back as the typed inner failure, not a thrown error", async () => {
    withResources({
      sendTemplateTest: async () => ({
        ok: false,
        code: "recipient_not_allowlisted",
        detail: "Recipient phone number not in allowed list",
      }),
    });
    const res = await sendTemplateTest({ data: SEND });
    expect(res).toEqual({
      ok: true,
      data: {
        ok: false,
        code: "recipient_not_allowlisted",
        detail: "Recipient phone number not in allowed list",
      },
    });
  });

  test("the audit record carries NO recipient and NO parameter value", async () => {
    // THIS TEST EXISTS TO FAIL the moment someone "helpfully" adds the
    // recipient to the audit line. Audit logs are not per-phone erasable, so a
    // number here would silently break GDPR erasure completeness — while the
    // full recipient already lives in the data-plane outbound_messages row,
    // which retention and eraseByPhone do govern.
    withResources({ sendTemplateTest: async () => ({ ok: true, messageId: "wamid.SENT" }) });
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await sendTemplateTest({
        data: { ...SEND, to: "+34 600-00-00-11", bodyParams: ["Ada Lovelace"] },
      });
    } finally {
      console.info = original;
    }
    const audit = emitted.find((line) => line.includes('"area":"audit"'));
    expect(audit).toBeDefined();
    expect(audit).toContain('"action":"template_test_send"');
    expect(audit).toContain('"messageId":"wamid.SENT"');
    expect(audit).not.toContain("34600000011");
    expect(audit).not.toContain("600");
    expect(audit).not.toContain("Ada Lovelace");
  });
});

// --- Broadcasts (routes/broadcasts.tsx, routes/broadcasts_.$broadcastId.tsx) ---

describe("broadcasts", () => {
  const BC = `bc_${"a".repeat(32)}`;
  const BC2 = `bc_${"b".repeat(32)}`;
  const page = { items: [], nextCursor: null };

  test("listBroadcasts forwards the cursor and the resolved WABA, never an account", async () => {
    const calls: unknown[][] = [];
    withResources({
      readBroadcasts: async (...args: unknown[]) => {
        calls.push(args);
        return { scope: {}, data: page };
      },
    });
    const res = await listBroadcasts({ data: { wabaId: "waba-a", cursor: BC, accountId: "evil" } as never });
    expect(res.ok).toBe(true);
    expect(calls).toEqual([[{ organizationId: ORG_ID, wabaId: "waba-a" }, { cursor: BC, limit: 20 }]]);
  });

  test("listBroadcasts refuses a malformed cursor before the gateway", async () => {
    let called = false;
    withResources({
      readBroadcasts: async () => {
        called = true;
        return { scope: {}, data: page };
      },
    });
    expect(() => listBroadcasts({ data: { cursor: "1; DROP" } })).toThrow("invalid broadcastId");
    expect(called).toBe(false);
  });

  test("getBroadcast validates the id, status and cursor, then forwards them", async () => {
    const calls: unknown[][] = [];
    withResources({
      readBroadcast: async (...args: unknown[]) => {
        calls.push(args);
        return { scope: {}, data: null };
      },
    });
    expect(() => getBroadcast({ data: { broadcastId: "nope" } })).toThrow("invalid broadcastId");
    expect(() => getBroadcast({ data: { broadcastId: BC, status: "delivered" as never } })).toThrow(
      "invalid status",
    );
    expect(() => getBroadcast({ data: { broadcastId: BC, cursor: "-1" } })).toThrow("invalid cursor");
    expect(calls).toEqual([]);
    const res = await getBroadcast({ data: { broadcastId: BC, status: "failed", cursor: "99", wabaId: "waba-a" } });
    expect(res).toMatchObject({ ok: true, data: null });
    expect(calls).toEqual([
      [
        { organizationId: ORG_ID, wabaId: "waba-a" },
        { broadcastId: BC, status: "failed", cursor: "99", limit: 100 },
      ],
    ]);
  });

  test("cancelBroadcast: an operator cancels, with the session's account and an ids-only audit line", async () => {
    const calls: unknown[][] = [];
    withResources({
      cancelBroadcast: async (...args: unknown[]) => {
        calls.push(args);
        return { id: BC, status: "cancelled" };
      },
    });
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    let res: Awaited<ReturnType<typeof cancelBroadcast>>;
    try {
      res = await cancelBroadcast({ data: { wabaId: "waba-a", broadcastId: BC } });
    } finally {
      console.info = original;
    }
    expect(res).toMatchObject({ ok: true, data: { status: "cancelled" } });
    expect(calls).toEqual([[{ wabaId: "waba-a", broadcastId: BC }, "account-a"]]);
    const audit = emitted.find((line) => line.includes('"area":"audit"'));
    expect(audit).toContain('"action":"broadcast_cancel"');
    expect(audit).toContain(BC);
    expect(audit).not.toMatch(/\d{9,}/);
  });

  const BROADCAST = {
    wabaId: "waba-a",
    phoneNumberId: "phone-a",
    templateName: "order_ready",
    languageCode: "es",
    label: "Friday pickups",
    columns: [{ kind: "body", key: "1" }],
    recipients: [
      { to: "34600111222", values: ["Ana Lovelace"] },
      { to: "34600333444", values: ["Luis"] },
    ],
    idempotencyKey: "0f8fad5b-d9cb-469f-a165-70867728950e",
  };

  async function auditOf(run: () => Promise<unknown>): Promise<string | undefined> {
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await run();
    } finally {
      console.info = original;
    }
    return emitted.find((line) => line.includes('"area":"audit"'));
  }

  test("createBroadcast: an operator starts one with the session's account, and the audit line holds ids and counts only", async () => {
    const calls: unknown[][] = [];
    withResources({
      createBroadcast: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, replayed: false, broadcast: { id: BC, total: 2 } };
      },
    });
    let res: Awaited<ReturnType<typeof createBroadcast>> | undefined;
    const audit = await auditOf(async () => {
      res = await createBroadcast({ data: BROADCAST });
    });
    expect(res).toMatchObject({ ok: true, data: { ok: true, broadcast: { id: BC } } });
    expect(calls).toEqual([[{ ...BROADCAST, wabaId: "waba-a" }, "account-a"]]);
    expect(audit).toContain('"action":"broadcast_create"');
    expect(audit).toContain('"recipients":2');
    expect(audit).toContain(BC);
    expect(audit).not.toContain("34600");
    expect(audit).not.toContain("Ana Lovelace");
    expect(audit).not.toContain("Friday pickups");
  });

  test("dismissProactiveAlert: hides it for the workspace, and a viewer may not", async () => {
    const calls: unknown[][] = [];
    withResources({
      dismissProactiveAlert: async (...args: unknown[]) => {
        calls.push(args);
        return true;
      },
    });
    const ref = { category: "send_blocked", wabaId: "1001", raisedAt: 1_700_000_000_000 } as const;
    expect(await dismissProactiveAlert({ data: { ...ref, organizationId: ORG_ID } })).toEqual({ ok: true, data: true });
    expect(calls).toEqual([["account-a", ref]]);
    fakeDeniedActions = new Set(["operate"]);
    expect(await dismissProactiveAlert({ data: { ...ref, organizationId: ORG_ID } })).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(calls).toHaveLength(1);
  });

  test("createBroadcast: a viewer is refused typed forbidden and the gateway is untouched", async () => {
    let called = false;
    withResources({
      createBroadcast: async () => {
        called = true;
        return { ok: false, code: "no_phone", detail: null };
      },
    });
    fakeDeniedActions = new Set(["operate"]);
    const res = await createBroadcast({ data: BROADCAST });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("createBroadcast: a WABA the account does not own is refused before the gateway", async () => {
    let called = false;
    withResources({
      createBroadcast: async () => {
        called = true;
        return { ok: false, code: "no_phone", detail: null };
      },
    });
    const res = await createBroadcast({ data: { ...BROADCAST, wabaId: "waba-foreign" } });
    expect(res).toMatchObject({ ok: false, kind: "unreachable" });
    expect(called).toBe(false);
  });

  test("createBroadcast: a workspace in its unpaid setup window is refused, audited denied, the gateway untouched", async () => {
    let called = false;
    withResources({
      createBroadcast: async () => {
        called = true;
        return { ok: false, code: "no_phone", detail: null };
      },
      listAccountResources: async () => {
        const resources = resourcesFor("account-a");
        return { ...resources, account: { ...resources.account, billingStatus: "setup" } };
      },
    });
    let res: Awaited<ReturnType<typeof createBroadcast>> | undefined;
    const audit = await auditOf(async () => {
      res = await createBroadcast({ data: BROADCAST });
    });
    expect(res).toEqual({ ok: true, data: { ok: false, code: "setup_window", detail: null } });
    expect(called).toBe(false);
    expect(audit).toContain('"outcome":"denied"');
    expect(audit).toContain('"detail":"setup_window"');
  });

  test("cancelBroadcast: one that had already finished is audited failed (ended), not success", async () => {
    withResources({ cancelBroadcast: async () => ({ id: BC, status: "completed" }) });
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    let res: Awaited<ReturnType<typeof cancelBroadcast>>;
    try {
      res = await cancelBroadcast({ data: { wabaId: "waba-a", broadcastId: BC } });
    } finally {
      console.info = original;
    }
    expect(res).toMatchObject({ ok: true, data: { status: "completed" } });
    const audit = emitted.find((line) => line.includes('"area":"audit"'));
    expect(audit).toContain('"outcome":"failed"');
    expect(audit).toContain('"detail":"ended"');
  });

  test("cancelBroadcast: a viewer is refused typed forbidden and the gateway is untouched", async () => {
    let called = false;
    withResources({
      cancelBroadcast: async () => {
        called = true;
        return null;
      },
    });
    fakeDeniedActions = new Set(["operate"]);
    const res = await cancelBroadcast({ data: { wabaId: "waba-a", broadcastId: BC } });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("cancelBroadcast: a WABA the account does not own is refused, a missing id comes back null", async () => {
    let calls = 0;
    withResources({
      cancelBroadcast: async () => {
        calls++;
        return null;
      },
    });
    const foreign = await cancelBroadcast({ data: { wabaId: "waba-foreign", broadcastId: BC } });
    expect(foreign).toMatchObject({ ok: false, kind: "unreachable" });
    expect(calls).toBe(0);
    expect(await cancelBroadcast({ data: { wabaId: "waba-a", broadcastId: BC2 } })).toEqual({ ok: true, data: null });
  });
});

// --- Scheduled sends (routes/scheduled.tsx) ---

describe("scheduled", () => {
  const page = { items: [], counts: {}, nextCursor: null };
  const cancelled = { state: "cancelled", scheduled: { key: "appt-1", status: "cancelled" } };

  async function audited<T>(run: () => Promise<T>): Promise<{ res: T; audit: string | undefined }> {
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      const res = await run();
      return { res, audit: emitted.find((line) => line.includes('"area":"audit"')) };
    } finally {
      console.info = original;
    }
  }

  test("listScheduled forwards status, cursor and the resolved WABA, never an account", async () => {
    const calls: unknown[][] = [];
    withResources({
      readScheduled: async (...args: unknown[]) => {
        calls.push(args);
        return { scope: {}, data: page };
      },
    });
    const res = await listScheduled({
      data: { wabaId: "waba-a", status: "sent", cursor: "appt-1", accountId: "evil" } as never,
    });
    expect(res.ok).toBe(true);
    expect(calls).toEqual([
      [{ organizationId: ORG_ID, wabaId: "waba-a" }, { status: "sent", cursor: "appt-1", limit: 50 }],
    ]);
  });

  test("listScheduled refuses a bad status or cursor before the gateway", async () => {
    let called = false;
    withResources({
      readScheduled: async () => {
        called = true;
        return { scope: {}, data: page };
      },
    });
    expect(() => listScheduled({ data: { status: "queued" as never } })).toThrow("invalid status");
    expect(() => listScheduled({ data: { cursor: "a/b" } })).toThrow("invalid cursor");
    expect(called).toBe(false);
  });

  test("cancelScheduled: an operator cancels, with the session's account and an ids-only audit line", async () => {
    const calls: unknown[][] = [];
    withResources({
      cancelScheduled: async (...args: unknown[]) => {
        calls.push(args);
        return cancelled;
      },
    });
    const { res, audit } = await audited(() => cancelScheduled({ data: { wabaId: "waba-a", key: "appt-1" } }));
    expect(res).toMatchObject({ ok: true, data: { state: "cancelled" } });
    expect(calls).toEqual([[{ wabaId: "waba-a", key: "appt-1" }, "account-a"]]);
    expect(audit).toContain('"action":"scheduled_cancel"');
    expect(audit).toContain('"resource":{"wabaId":"waba-a","key":"appt-1"}');
    expect(audit).not.toContain('"to"');
  });

  test("scheduleSend: an operator schedules with the session's account and an audit line without recipient or values", async () => {
    const calls: unknown[][] = [];
    withResources({
      scheduleSend: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: false, code: "key_exists", detail: null, existing: { key: "appt-1", status: "pending" } };
      },
    });
    const input = {
      wabaId: "waba-a",
      phoneNumberId: "phone-a",
      to: "+34 600 111 222",
      templateName: "reminder",
      languageCode: "es",
      bodyValues: { nombre: "Ana" },
      key: "appt-1",
      sendAt: 1_800_000_000_000,
      expiresAt: 1_800_003_600_000,
      accountId: "evil",
    };
    const { res, audit } = await audited(() => scheduleSend({ data: input as never }));
    expect(res).toMatchObject({ ok: true, data: { ok: false, code: "key_exists" } });
    const { accountId: _evil, ...sent } = input;
    expect(calls).toEqual([[{ ...sent, to: "34600111222" }, "account-a"]]);
    expect(audit).toContain('"action":"scheduled_create"');
    expect(audit).toContain('"key":"appt-1"');
    expect(audit).toContain('"values":1');
    expect(audit).toContain('"detail":"key_exists"');
    expect(audit).not.toContain("600");
    expect(audit).not.toContain("Ana");
  });

  const SCHEDULE = {
    wabaId: "waba-a",
    phoneNumberId: "phone-a",
    to: "34600111222",
    templateName: "reminder",
    languageCode: "es",
    key: "appt-1",
    sendAt: 1_800_000_000_000,
    expiresAt: 1_800_003_600_000,
  };

  test("scheduleSend: a viewer is refused typed forbidden and the gateway is untouched", async () => {
    let called = false;
    withResources({
      scheduleSend: async () => {
        called = true;
        return { ok: true, scheduled: {} };
      },
    });
    fakeDeniedActions = new Set(["operate"]);
    const res = await scheduleSend({ data: SCHEDULE });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("scheduleSend: a WABA the account does not own is refused before the gateway", async () => {
    let calls = 0;
    withResources({
      scheduleSend: async () => {
        calls++;
        return { ok: true, scheduled: {} };
      },
    });
    const foreign = await scheduleSend({ data: { ...SCHEDULE, wabaId: "waba-foreign" } });
    expect(foreign).toMatchObject({ ok: false, kind: "unreachable" });
    expect(calls).toBe(0);
  });

  test("scheduleSend refuses a bad key or time before the gateway", () => {
    const base = {
      wabaId: "waba-a",
      phoneNumberId: "phone-a",
      to: "34600111222",
      templateName: "reminder",
      languageCode: "es",
      sendAt: 1_800_000_000_000,
      expiresAt: 1_800_003_600_000,
    };
    expect(() => scheduleSend({ data: { ...base, key: "a/b" } })).toThrow("invalid key");
    expect(() => scheduleSend({ data: { ...base, key: "k", sendAt: "tomorrow" } as never })).toThrow(
      "sendAt must be epoch milliseconds",
    );
  });

  test("cancelScheduled: not_pending is audited as failed with its state", async () => {
    withResources({ cancelScheduled: async () => ({ state: "not_pending", scheduled: { status: "sent" } }) });
    const { res, audit } = await audited(() => cancelScheduled({ data: { wabaId: "waba-a", key: "appt-1" } }));
    expect(res).toMatchObject({ ok: true, data: { state: "not_pending" } });
    expect(audit).toContain('"outcome":"failed"');
    expect(audit).toContain('"detail":"not_pending"');
  });

  test("cancelScheduled: unchanged on a send that expired meanwhile is audited as failed", async () => {
    withResources({ cancelScheduled: async () => ({ state: "unchanged", scheduled: { status: "failed" } }) });
    const { audit } = await audited(() => cancelScheduled({ data: { wabaId: "waba-a", key: "appt-1" } }));
    expect(audit).toContain('"outcome":"failed"');
    expect(audit).toContain('"detail":"ended"');
    withResources({ cancelScheduled: async () => ({ state: "unchanged", scheduled: { status: "cancelled" } }) });
    expect((await audited(() => cancelScheduled({ data: { wabaId: "waba-a", key: "appt-1" } }))).audit).toContain(
      '"outcome":"success"',
    );
  });

  test("cancelScheduled: a viewer is refused typed forbidden and the gateway is untouched", async () => {
    let called = false;
    withResources({
      cancelScheduled: async () => {
        called = true;
        return cancelled;
      },
    });
    fakeDeniedActions = new Set(["operate"]);
    const res = await cancelScheduled({ data: { wabaId: "waba-a", key: "appt-1" } });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("cancelScheduled: a WABA the account does not own is refused, a bad key never reaches the gateway", async () => {
    let calls = 0;
    withResources({
      cancelScheduled: async () => {
        calls++;
        return cancelled;
      },
    });
    const foreign = await cancelScheduled({ data: { wabaId: "waba-foreign", key: "appt-1" } });
    expect(foreign).toMatchObject({ ok: false, kind: "unreachable" });
    expect(() => cancelScheduled({ data: { wabaId: "waba-a", key: "a/b" } })).toThrow("invalid key");
    expect(calls).toBe(0);
  });
});

// --- New template (routes/templates_.new.tsx + components/templates/template-editor.tsx) ---

/**
 * These live here, next to `sendTemplateTest`, rather than in a file of their
 * own: the auth seam and the tenant module are mocked ONCE at this file's top
 * level, and those registrations are process-global and outlive the file (see
 * the header, and `helpers/server-fn-mocks`). A second file re-registering them
 * would be a fresh instance of exactly the hazard that helper exists to close.
 */
describe("uploadTemplateSample (a media header's file)", () => {
  const form = (file: File, format = "image") => {
    const data = new FormData();
    data.set("wabaId", "waba-a");
    data.set("format", format);
    data.set("file", file);
    return data;
  };
  const png = new File([new Uint8Array([1, 2, 3])], "promo-ana.png", { type: "image/png" });

  test("forwards the bytes to the resolved account, without the file's name", async () => {
    const calls: unknown[][] = [];
    withResources({
      uploadTemplateSample: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, handle: "4::aW" };
      },
    });
    expect(await uploadTemplateSample({ data: form(png) })).toEqual({ ok: true, data: { ok: true, handle: "4::aW" } });
    expect(calls).toEqual([
      [{ wabaId: "waba-a", format: "image", mimeType: "image/png", bytes: new Uint8Array([1, 2, 3]).buffer }, "account-a"],
    ]);
  });

  test("refuses a file the header cannot take, and a member who cannot configure", async () => {
    let called = false;
    withResources({
      uploadTemplateSample: async () => {
        called = true;
        return { ok: true, handle: "4::aW" };
      },
    });
    expect(() => uploadTemplateSample({ data: form(png, "video") })).toThrow("video/mp4");
    expect(() => uploadTemplateSample({ data: form(png, "audio") })).toThrow("header format must be");
    fakeDeniedActions = new Set(["configure"]);
    expect(await uploadTemplateSample({ data: form(png) })).toMatchObject({ ok: false, kind: "forbidden" });
    expect(called).toBe(false);
  });
});

describe("uploadHeaderMedia (a file to send)", () => {
  const form = (phoneNumberId?: string) => {
    const data = new FormData();
    data.set("wabaId", "waba-a");
    data.set("format", "document");
    data.set("file", new File([new Uint8Array([1])], "menu.pdf", { type: "application/pdf" }));
    if (phoneNumberId) data.set("phoneNumberId", phoneNumberId);
    return data;
  };

  test("takes the send's permission, not the authoring one", async () => {
    const calls: unknown[][] = [];
    withResources({
      uploadHeaderMedia: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, id: "900" };
      },
    });
    fakeDeniedActions = new Set(["configure"]);
    expect(await uploadHeaderMedia({ data: form("phone-a") })).toEqual({ ok: true, data: { ok: true, id: "900" } });
    expect(calls).toEqual([
      [{ wabaId: "waba-a", phoneNumberId: "phone-a", format: "document", mimeType: "application/pdf", bytes: new Uint8Array([1]).buffer }, "account-a"],
    ]);
    fakeDeniedActions = new Set(["operate"]);
    expect(await uploadHeaderMedia({ data: form("phone-a") })).toMatchObject({ ok: false, kind: "forbidden" });
    expect(calls).toHaveLength(1);
    expect(() => uploadHeaderMedia({ data: form() })).toThrow("phoneNumberId is required");
  });
});

describe("createTemplate (New template page)", () => {
  const DRAFT = {
    wabaId: "waba-a",
    name: "order_update",
    language: "en_US",
    category: "UTILITY" as const,
    bodyText: "Hi {{1}}, your order is on its way.",
    bodyExamples: ["Ada"],
  };

  test("forwards the validated draft and the resolved accountId to the binding", async () => {
    const calls: unknown[][] = [];
    withResources({
      createTemplate: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, id: "1234567890", status: "PENDING", category: "UTILITY" };
      },
    });
    const res = await createTemplate({ data: DRAFT });
    expect(res).toEqual({
      ok: true,
      data: { ok: true, id: "1234567890", status: "PENDING", category: "UTILITY" },
    });
    expect(calls).toEqual([[DRAFT, "account-a"]]);
  });

  test("refuses every draft the gateway must never be asked to author", () => {
    // The gateway re-checks these shapes and THROWS on them, so its throws are
    // unreachable only while THIS validator is the strict one. Each case is a
    // sentence the sheet can show instead of a server error.
    expect(() => validateCreateTemplateInput({ ...DRAFT, name: "Order_Update" })).toThrow(
      /lowercase/,
    );
    expect(() => validateCreateTemplateInput({ ...DRAFT, name: "order-update" })).toThrow(
      /lowercase/,
    );
    expect(() => validateCreateTemplateInput({ ...DRAFT, language: "english" })).toThrow(/language/);
    expect(() => validateCreateTemplateInput({ ...DRAFT, category: "AUTHENTICATION" })).toThrow(
      /MARKETING or UTILITY/,
    );
    expect(() => validateCreateTemplateInput({ ...DRAFT, wabaId: undefined })).toThrow(/wabaId/);
    // The agreement with the send surface, enforced on the SERVER: a body the
    // "Send test" sheet could not read is a body this cannot author.
    expect(() =>
      validateCreateTemplateInput({ ...DRAFT, bodyText: "Hi {{customer_name}}" }),
    ).toThrow(/Named parameters/);
    expect(() => validateCreateTemplateInput({ ...DRAFT, bodyText: "Hi {{1}}, ref {{3}}" })).toThrow(
      /no gaps/,
    );
    expect(() => validateCreateTemplateInput({ ...DRAFT, bodyText: "" })).toThrow(/empty/);
    // One example per variable, no more and no fewer: Meta requires an example
    // value for every parameter, and a mismatch would misalign them silently.
    expect(() => validateCreateTemplateInput({ ...DRAFT, bodyExamples: [] })).toThrow(
      /exactly 1 example/,
    );
    expect(() => validateCreateTemplateInput({ ...DRAFT, bodyExamples: ["Ada", "extra"] })).toThrow(
      /exactly 1 example/,
    );
    expect(() => validateCreateTemplateInput({ ...DRAFT, bodyExamples: ["  "] })).toThrow(
      /needs an example value/,
    );
    // The send validator's exact character rules: an example travels to Meta as
    // content in the same way a send parameter does.
    expect(() => validateCreateTemplateInput({ ...DRAFT, bodyExamples: ["one\ntwo"] })).toThrow(
      /line breaks/,
    );
    // The footer and button rules are the create validator's own walls.
    expect(() => validateCreateTemplateInput({ ...DRAFT, footerText: "Hi {{1}}" })).toThrow(
      /placeholders/,
    );
    expect(() =>
      validateCreateTemplateInput({ ...DRAFT, footerText: "x".repeat(61) }),
    ).toThrow(/too long/);
    expect(() => validateCreateTemplateInput({ ...DRAFT, footerText: "a\nb" })).toThrow(
      /line breaks/,
    );
    expect(
      validateCreateTemplateInput({
        ...DRAFT,
        buttons: [{ text: "Open", url: "https://e.com/track" }],
      }),
    ).toEqual(expect.objectContaining({ buttons: [{ text: "Open", url: "https://e.com/track" }] }));
    expect(() =>
      validateCreateTemplateInput({
        ...DRAFT,
        buttons: [{ text: "Status", url: "https://e.com/s/{{1}}" }],
      }),
    ).toThrow(/example/);
    expect(() =>
      validateCreateTemplateInput({
        ...DRAFT,
        buttons: [{ text: "x", url: "ftp://e.com" }],
      }),
    ).toThrow(/https/);
    expect(() =>
      validateCreateTemplateInput({
        ...DRAFT,
        buttons: Array.from({ length: 4 }, () => ({ text: "x", url: "https://e.com" })),
      }),
    ).toThrow(/3 button/);
  });

  test("keeps the body byte-for-byte, so the preview cannot be a lie", () => {
    // Whitespace at either end is part of the message Meta will store. Trimming
    // it here would make what the operator previewed differ from what is sent.
    const spaced = validateCreateTemplateInput({ ...DRAFT, bodyText: "  Hi {{1}}  " });
    expect(spaced.bodyText).toBe("  Hi {{1}}  ");
  });

  test("requires configure: a role without it is refused and the binding is never touched", async () => {
    // Authoring is durable tenant state at Meta under the business's name — the
    // `configure` class, not `operate`. A viewer or operator session cannot
    // spend the WABA's template quota or its review standing.
    let called = false;
    withResources({
      createTemplate: async () => {
        called = true;
        return { ok: true, id: "1", status: "PENDING", category: "UTILITY" };
      },
    });
    fakeDeniedActions = new Set(["configure"]);
    const res = await createTemplate({ data: DRAFT });
    // Classified from the error's TYPE (eccos-k5a): a permission refusal is
    // `forbidden`, never `unreachable`.
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("fails closed without a session", async () => {
    let called = false;
    withResources({
      createTemplate: async () => {
        called = true;
        return { ok: true, id: "1", status: "PENDING", category: "UTILITY" };
      },
    });
    fakeSessionHeaders = null;
    const res = await createTemplate({ data: DRAFT });
    expect(res).toMatchObject({ ok: false, kind: "unauthenticated" });
    expect(called).toBe(false);
  });

  test("a WABA the account does not own is refused before Meta is called", async () => {
    let called = false;
    withResources({
      createTemplate: async () => {
        called = true;
        return { ok: true, id: "1", status: "PENDING", category: "UTILITY" };
      },
    });
    const res = await createTemplate({ data: { ...DRAFT, wabaId: "waba-foreign" } });
    expect(res).toMatchObject({ ok: false, kind: "unreachable" });
    expect(called).toBe(false);
  });

  test("a refused creation comes back as the typed inner failure, not a thrown error", async () => {
    withResources({
      createTemplate: async () => ({ ok: false, code: "name_taken", detail: "already exists" }),
    });
    expect(await createTemplate({ data: DRAFT })).toEqual({
      ok: true,
      data: { ok: false, code: "name_taken", detail: "already exists" },
    });
  });

  test("the audit record carries NO body text and NO example value", async () => {
    // THIS TEST EXISTS TO FAIL the moment someone "helpfully" adds the body to
    // the audit line. Body text and example values are message content, and
    // audit logs are neither retention-expired nor reachable by `eraseByPhone`
    // — content written here could never be erased again. The template NAME is
    // an identifier and stays, exactly as it does for `template_test_send`.
    withResources({
      createTemplate: async () => ({
        ok: true,
        id: "1234567890",
        status: "PENDING",
        category: "MARKETING",
      }),
    });
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await createTemplate({
        data: {
          ...DRAFT,
          bodyText: "Hi {{1}}, your parcel reaches you today.",
          bodyExamples: ["Ada Lovelace"],
        },
      });
    } finally {
      console.info = original;
    }
    const audit = emitted.find((line) => line.includes('"area":"audit"'));
    expect(audit).toBeDefined();
    expect(audit).toContain('"action":"template_create"');
    expect(audit).toContain('"template":"order_update"');
    expect(audit).toContain('"templateId":"1234567890"');
    expect(audit).toContain('"category":"UTILITY"');
    expect(audit).not.toContain("parcel");
    expect(audit).not.toContain("Ada Lovelace");
  });
});

describe("deleteTemplate (row action)", () => {
  const TARGET = { wabaId: "waba-a", name: "order_update", templateId: "1234567890" };

  test("forwards the name AND the Graph id, so one translation is removed", async () => {
    // Never a bare name: Meta's name-only DELETE removes every language of the
    // template, and the row the operator clicked is one name+language pair.
    const calls: unknown[][] = [];
    withResources({
      deleteTemplate: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true };
      },
    });
    expect(await deleteTemplate({ data: TARGET })).toEqual({ ok: true, data: { ok: true } });
    expect(calls).toEqual([[TARGET, "account-a"]]);
  });

  test("refuses a target the gateway must never be asked to delete", () => {
    expect(() => validateDeleteTemplateInput({ ...TARGET, templateId: "" })).toThrow(/template id/);
    expect(() => validateDeleteTemplateInput({ ...TARGET, templateId: "abc" })).toThrow(
      /template id/,
    );
    expect(() => validateDeleteTemplateInput({ ...TARGET, name: "Order Update" })).toThrow(
      /template name/,
    );
    expect(() => validateDeleteTemplateInput({ ...TARGET, wabaId: undefined })).toThrow(/wabaId/);
  });

  test("requires configure, and audits the identifiers only", async () => {
    withResources({ deleteTemplate: async () => ({ ok: true }) });
    fakeDeniedActions = new Set(["configure"]);
    expect(await deleteTemplate({ data: TARGET })).toMatchObject({
      ok: false,
      kind: "forbidden",
      reason: "missing-permission",
    });

    fakeDeniedActions = new Set();
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await deleteTemplate({ data: TARGET });
    } finally {
      console.info = original;
    }
    const audit = emitted.find((line) => line.includes('"area":"audit"'));
    expect(audit).toContain('"action":"template_delete"');
    expect(audit).toContain('"templateId":"1234567890"');
  });
});

// --- Webhooks view (routes/webhooks.tsx) ---

describe("getSubscriberConfig / setSubscriberConfig / resubscribe (Webhooks view)", () => {
  test("getSubscriberConfig reachable: returns the config without the secret", async () => {
    withResources({
      // `lastForward` is part of `SubscriberConfig`: the Webhooks page reads it
      // for the "last forward" cell, so a mock without it is off-contract.
      getSubscriberConfig: async () => ({
        url: "https://example.com/webhook",
        hasSecret: true,
        lastForward: null,
      }),
    });
    const res = await getSubscriberConfig();
    expect(res).toEqual({
      ok: true,
      data: { url: "https://example.com/webhook", hasSecret: true, lastForward: null },
    });
  });

  test("getSubscriberConfig unreachable: missing binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    const res = await getSubscriberConfig();
    expect(res).toEqual(unreachable(UNCONFIGURED_ERROR));
  });

  test("setSubscriberConfig reachable: forwards the rotation payload", async () => {
    const received: unknown[] = [];
    withResources({
      setSubscriberConfig: async (input: unknown) => {
        received.push(input);
        return { ok: true };
      },
    });
    const res = await setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com", secret: "s3cr3t" } });
    expect(res).toEqual({ ok: true, data: { ok: true } });
    expect(received).toEqual([{ url: "https://new.example.com", secret: "s3cr3t" }]);
  });

  test("setSubscriberConfig can REMOVE the target, which it could not say before", async () => {
    // `url` used to be required, so the console had no way to stop forwarding:
    // the only exit was a URL nobody listens on, which keeps failing deliveries
    // against a destination that is gone. `null` is that exit, and the gateway
    // holds the queue afterwards rather than burning attempts.
    const received: unknown[] = [];
    withResources({
      setSubscriberConfig: async (input: unknown) => {
        received.push(input);
        return { ok: true };
      },
    });
    const res = await setSubscriberConfig({ data: { wabaId: "waba-a", url: null } });
    expect(res).toEqual({ ok: true, data: { ok: true } });
    // No `secret` key at all: removing a target keeps the stored secret, so
    // re-pointing at a receiver does not quietly change what it must verify.
    expect(received).toEqual([{ url: null }]);
  });

  test("removing the secret is its own operation, spelled null", async () => {
    const received: unknown[] = [];
    withResources({
      setSubscriberConfig: async (input: unknown) => {
        received.push(input);
        return { ok: true };
      },
    });
    await setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com", secret: null } });
    expect(received).toEqual([{ url: "https://new.example.com", secret: null }]);
  });

  test("an omitted secret means KEEP, and travels as an absence", async () => {
    const received: unknown[] = [];
    withResources({
      setSubscriberConfig: async (input: unknown) => {
        received.push(input);
        return { ok: true };
      },
    });
    await setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com" } });
    expect(received).toEqual([{ url: "https://new.example.com" }]);
  });

  test("messagesOnly reaches a number's own target as sent, and only as a boolean", async () => {
    const received: unknown[] = [];
    withResources({
      setSubscriberConfig: async (input: unknown) => {
        received.push(input);
        return { ok: true };
      },
    });
    for (const messagesOnly of [true, false]) await setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com", messagesOnly } });
    expect(received).toEqual([
      { url: "https://new.example.com", messagesOnly: true },
      { url: "https://new.example.com", messagesOnly: false },
    ]);
    expect(() => setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com", messagesOnly: "yes" as never } })).toThrow(/messagesOnly/);
  });

  test("an empty-string secret is REFUSED, not read as 'keep'", () => {
    // THE AMBIGUITY THIS CLOSES. An empty box used to mean "keep", so "I did
    // not touch it" and "I want it gone" were the same request. Clearing has
    // its own spelling now (`null`), and the console refuses the form state
    // that used to mean two things — as the gateway does.
    withResources({ setSubscriberConfig: async () => ({ ok: true }) });
    expect(() =>
      setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com", secret: "   " } }),
    ).toThrow(/pass null to remove it/);
  });

  test("an empty url is still refused: removal is null, never a blank field", () => {
    withResources({ setSubscriberConfig: async () => ({ ok: true }) });
    expect(() => setSubscriberConfig({ data: { wabaId: "waba-a", url: "" } })).toThrow(
      /url must be a non-empty string/,
    );
  });

  test("hasForwardingTarget answers the checklist with a boolean, never a config", async () => {
    // It rides every page load for the sidebar checklist, so it returns the one
    // bit that is asked of it — the URL itself is nobody's business outside the
    // Webhooks page.
    withResources({
      getSubscriberConfig: async () => ({
        url: "https://example.com/webhook",
        hasSecret: true,
        lastForward: null,
      }),
    });
    expect(await hasForwardingTarget()).toBe(true);

    withResources({
      getSubscriberConfig: async () => ({ url: null, hasSecret: false, lastForward: null }),
    });
    expect(await hasForwardingTarget()).toBe(false);
  });

  test("hasForwardingTarget says null, not false, when the read fails", async () => {
    // The held banner fires on one pending row, so a failed read answered as
    // "no target" would send an account that HAS one to go set it. The root
    // loader never asks for an account with no WABA; that case is its own false.
    withResources({});
    gatewayBinding = undefined;
    expect(await hasForwardingTarget()).toBeNull();
  });

  test("getDeployment carries the gateway's content window and the support address", async () => {
    withResources({ getContentRetentionDays: async () => 45 });
    expect(await getDeployment()).toEqual({ supportEmail: null, contentRetentionDays: 45 });
    workerEnv.SUPPORT_EMAIL = " help@example.com ";
    expect(await getDeployment()).toEqual({ supportEmail: "help@example.com", contentRetentionDays: 45 });
    delete workerEnv.SUPPORT_EMAIL;
    gatewayBinding = undefined;
    expect(await getDeployment()).toEqual({ supportEmail: null, contentRetentionDays: null });
  });

  test("getDeployment needs a session and no organization permission, and rounds the days", async () => {
    // A deployment-wide constant: a member whose role cannot `view` still gets it.
    withResources({ getContentRetentionDays: async () => 29.6 });
    fakeDeniedActions.add("view");
    try {
      expect((await getDeployment()).contentRetentionDays).toBe(30);
    } finally {
      fakeDeniedActions.delete("view");
    }
    fakeSessionHeaders = null;
    expect((await getDeployment()).contentRetentionDays).toBeNull();
  });

  test("setSubscriberConfig unreachable: throw is surfaced as { ok: false }", async () => {
    withResources({
      setSubscriberConfig: async () => {
        throw new Error("write failed");
      },
    });
    const res = await setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com" } });
    expect(res).toEqual(unreachable("write failed"));
  });

  test("resubscribe reachable + Meta accepted", async () => {
    withResources({ resubscribe: async () => ({ ok: true }) });
    const res = await resubscribe({ data: { wabaId: "waba-a" } });
    expect(res).toEqual({ ok: true, data: { ok: true } });
  });

  test("resubscribe reachable but Meta rejected: inner error is preserved", async () => {
    withResources({ resubscribe: async () => ({ ok: false, error: "callback URL not verified" }) });
    const res = await resubscribe({ data: { wabaId: "waba-a" } });
    expect(res).toEqual({ ok: true, data: { ok: false, error: "callback URL not verified" } });
  });

  test("resubscribe unreachable: missing binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    const res = await resubscribe({ data: { wabaId: "waba-a" } });
    expect(res).toEqual(unreachable(UNCONFIGURED_ERROR));
  });
});

/**
 * eccos-lpk: /numbers can re-check a number whose provisioning has not landed.
 *
 * The point of this surface is the `pending` WABA, which every other server
 * function refuses to scope to — so these pin that it reaches the gateway at
 * all, that the account still comes from the organization link, and that a WABA
 * the account does not own never gets there.
 */
describe("recheckNumber (pending number on /numbers)", () => {
  test("forwards the owned WABA with the server-resolved account id", async () => {
    const calls: unknown[][] = [];
    withResources({
      reconcileWaba: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, status: "active", error: null };
      },
    });
    const res = await recheckNumber({ data: { wabaId: "waba-a" } });
    expect(res).toEqual({ ok: true, data: { ok: true, status: "active", error: null } });
    // The browser supplies the WABA id only; the account id is the link's.
    expect(calls).toEqual([["waba-a", "account-a"]]);
  });

  test("a still-pending answer is reported as-is, not dressed up as success", async () => {
    withResources({
      reconcileWaba: async () => ({
        ok: true,
        status: "pending",
        error: "subscribed_apps failed with HTTP 503",
      }),
    });
    const res = await recheckNumber({ data: { wabaId: "waba-a" } });
    expect(res).toEqual({
      ok: true,
      data: { ok: true, status: "pending", error: "subscribed_apps failed with HTTP 503" },
    });
  });

  test("a WABA the account does not own never reaches the gateway", async () => {
    let called = false;
    withResources({
      reconcileWaba: async () => {
        called = true;
        return { ok: true, status: "active", error: null };
      },
    });
    const res = await recheckNumber({ data: { wabaId: "waba-someone-else" } });
    expect(res).toEqual(
      unreachable('WABA "waba-someone-else" is not owned by account "account-a"'),
    );
    expect(called).toBe(false);
  });

  test("fails closed without a session", async () => {
    withResources({ reconcileWaba: async () => ({ ok: true, status: "active", error: null }) });
    fakeSessionHeaders = null;
    // The permission check now runs inside the failure boundary, so a lost
    // session comes back classified instead of escaping as a thrown 500.
    const res = await recheckNumber({ data: { wabaId: "waba-a" } });
    expect(res).toEqual({
      ok: false,
      kind: "unauthenticated",
      error: "authentication required",
    });
  });

  test("unreachable: missing binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    const res = await recheckNumber({ data: { wabaId: "waba-a" } });
    expect(res).toEqual(unreachable(UNCONFIGURED_ERROR));
  });
});

/** Remove number on /numbers: admin role, the account from the link, an ids-only audit line. */
describe("removeNumber", () => {
  async function audited(run: () => Promise<unknown>): Promise<Record<string, unknown>[]> {
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await run();
    } finally {
      console.info = original;
    }
    return emitted.filter((line) => line.includes('"area":"audit"')).map((line) => JSON.parse(line));
  }

  test("removes the owned WABA with the server-resolved account id and audits ids and the count", async () => {
    const calls: unknown[][] = [];
    withResources({
      removeAccountWaba: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: true, phoneNumberIds: ["phone-1"], unsubscribed: true };
      },
    });
    let res: unknown;
    const lines = await audited(async () => {
      res = await removeNumber({ data: { wabaId: "waba-a" } });
    });
    expect(res).toEqual({ ok: true, data: { ok: true, phoneNumberIds: ["phone-1"], unsubscribed: true } });
    expect(calls).toEqual([["waba-a", "account-a"]]);
    expect(lines).toEqual([
      expect.objectContaining({ action: "waba_remove", accountId: "account-a", outcome: "success", resource: { wabaId: "waba-a", phones: 1 }, detail: null }),
    ]);
  });

  test("a WABA the account does not own never reaches the gateway, and is audited as denied", async () => {
    let called = false;
    withResources({
      removeAccountWaba: async () => {
        called = true;
        return { ok: true, phoneNumberIds: [], unsubscribed: true };
      },
    });
    let res: unknown;
    const lines = await audited(async () => {
      res = await removeNumber({ data: { wabaId: "waba-someone-else" } });
    });
    expect(res).toEqual({ ok: true, data: { ok: false, code: "not_found" } });
    expect(called).toBe(false);
    expect(lines).toEqual([expect.objectContaining({ outcome: "denied", detail: "not_owned" })]);
  });

  test("an operator is refused before the gateway is reached", async () => {
    let called = false;
    withResources({
      removeAccountWaba: async () => {
        called = true;
        return { ok: true, phoneNumberIds: [], unsubscribed: true };
      },
    });
    fakeDeniedActions = new Set(["configure", "administer", "erase"]);
    const res = await removeNumber({ data: { wabaId: "waba-a" } });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("a gateway that throws leaves a failure audit line", async () => {
    withResources({
      removeAccountWaba: async () => {
        throw new Error("control plane unavailable");
      },
    });
    let res: unknown;
    const lines = await audited(async () => {
      res = await removeNumber({ data: { wabaId: "waba-a" } });
    });
    expect(res).toMatchObject({ ok: false });
    expect(lines).toEqual([expect.objectContaining({ action: "waba_remove", outcome: "failed", detail: "error" })]);
  });
});

/**
 * The pasted-token connect form (eccos-up9), from the server boundary's side.
 *
 * These live here for the same reason the template ones do: the auth seam and
 * the tenant module are mocked once at this file's top level, and those
 * registrations are process-global.
 *
 * The token in these tests is a stand-in for a LIVE credential a human typed
 * into a browser, so half of what is asserted is where it must NOT go.
 */
describe("connectWithToken (pasted-token panel on Settings)", () => {
  const TOKEN = "EAAtestpastedtoken000000000000";

  test("forwards the token verbatim, once, with the account id from the org link", async () => {
    const calls: unknown[][] = [];
    withResources({
      connectWabaWithToken: async (...args: unknown[]) => {
        calls.push(args);
        return {
          ok: true,
          waba_id: "waba-new",
          phone_number_id: "phone-new",
          display_phone_number: "+34600000000",
          connected: [
            { waba_id: "waba-new", phone_number_id: "phone-new", display_phone_number: "+34600000000" },
          ],
          status: "active",
        };
      },
    });
    const res = await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN } });
    expect(res.ok).toBe(true);
    // The browser supplies the token; the account is never its to pick, and one
    // submit is exactly one crossing of the binding.
    expect(calls).toEqual([["account-a", TOKEN, undefined]]);
  });

  test("requires administer: a role without it is refused and the token never crosses the binding", async () => {
    // INVARIANT: permission is checked BEFORE the credential moves. This action
    // deposits a long-lived Meta token into tenant state, which is why it sits
    // with connect/exchange at `administer` rather than with `configure`.
    let called = false;
    withResources({
      connectWabaWithToken: async () => {
        called = true;
        return { ok: false, code: "failed", detail: null };
      },
    });
    fakeDeniedActions = new Set(["administer"]);
    const res = await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN } });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("fails closed without a session", async () => {
    let called = false;
    withResources({
      connectWabaWithToken: async () => {
        called = true;
        return { ok: false, code: "failed", detail: null };
      },
    });
    fakeSessionHeaders = null;
    const res = await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN } });
    expect(res).toMatchObject({ ok: false, kind: "unauthenticated" });
    expect(called).toBe(false);
  });

  test("refuses the pastes that are not a token", () => {
    // INVARIANT: the console validator is the strict one, which is what keeps
    // the gateway's mirrored throw unreachable. Each case is a sentence the
    // panel can show instead of a server error.
    expect(() => validateTokenConnectInput({ token: "" })).toThrow(/token is required/);
    expect(() => validateTokenConnectInput({ token: "   " })).toThrow(/token is required/);
    expect(() => validateTokenConnectInput({ token: "EAAshort" })).toThrow(/Meta access token/);
    expect(() => validateTokenConnectInput({ token: "x".repeat(1025) })).toThrow(/Meta access token/);
    // The two pastes that actually happen: a whole curl command, and a token
    // that wrapped across lines in a terminal.
    expect(() =>
      validateTokenConnectInput({ token: `curl -H "Authorization: Bearer ${TOKEN}"` }),
    ).toThrow(/no spaces/);
    expect(() => validateTokenConnectInput({ token: `EAAtestpasted\ntoken0000000000` })).toThrow(
      /no spaces/,
    );
    // Surrounding whitespace is a paste artefact, not an error.
    expect(validateTokenConnectInput({ token: `  ${TOKEN}\n` })).toEqual({ token: TOKEN });
    expect(validateTokenConnectInput({ token: TOKEN, wabaId: "100000000000001" })).toEqual({
      token: TOKEN,
      wabaId: "100000000000001",
    });
  });

  test("refuses a WABA id that is not one, and names the shape", () => {
    // INVARIANT: this is the ONE wabaId an operator types by hand — every other
    // one the console sends came out of its own registry — so it gets Meta's
    // real shape and a sentence the panel can show as a sentence. And, like
    // every message on this path, it names the SHAPE and never the value.
    const refusals = [
      () => validateTokenConnectInput({ token: TOKEN, wabaId: "waba b" }),
      // The paste that actually happens: the whole Business-settings URL.
      () =>
        validateTokenConnectInput({
          token: TOKEN,
          wabaId:
            "https://business.facebook.com/settings/whatsapp-business-accounts/100000000000001",
        }),
      () => validateTokenConnectInput({ token: TOKEN, wabaId: "1".repeat(33) }),
    ];
    for (const refuse of refusals) {
      expect(refuse).toThrow(/Business Account id/);
      expect(refuse).toThrow(/digits only/);
      try {
        refuse();
      } catch (error) {
        expect(String((error as Error).message)).not.toContain(TOKEN);
      }
    }
    expect(() => validateTokenConnectInput({ token: TOKEN, wabaId: 123 })).toThrow(
      /must be a string/,
    );
    // Paste artefacts are not errors, and an empty field is not an answer.
    expect(validateTokenConnectInput({ token: TOKEN, wabaId: "  100000000000001\n" })).toEqual({
      token: TOKEN,
      wabaId: "100000000000001",
    });
    expect(validateTokenConnectInput({ token: TOKEN, wabaId: "" })).toEqual({ token: TOKEN });
  });

  test("forwards the named WABA id as the seed", async () => {
    const calls: unknown[][] = [];
    withResources({
      connectWabaWithToken: async (...args: unknown[]) => {
        calls.push(args);
        return { ok: false, code: "no_phone", detail: null };
      },
    });
    await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN, wabaId: "100000000000001" } });
    // The id the operator typed reaches the gateway verbatim: it is what the
    // token is proven against, not a filter applied after discovery.
    expect(calls).toEqual([["account-a", TOKEN, "100000000000001"]]);
  });

  test("a refused named id is audited by code and id, with no token", async () => {
    withResources({
      connectWabaWithToken: async () => ({
        ok: false,
        code: "no_access",
        detail:
          "Unsupported get request. Object with ID '100000000000001' does not exist, cannot be loaded due to missing permissions, or does not support this operation.",
      }),
    });
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN, wabaId: "100000000000001" } });
    } finally {
      console.info = original;
    }
    const audit = emitted.find((line) => line.includes('"area":"audit"'));
    // A refusal is ABOUT that id, so the id is what makes the line reviewable —
    // and an id is an identifier, not a credential. The token still never
    // appears, in any fragment.
    expect(audit).toContain('"outcome":"failed"');
    expect(audit).toContain('"code":"no_access"');
    expect(audit).toContain('"wabaId":"100000000000001"');
    expect(audit).not.toContain(TOKEN);
    expect(audit).not.toContain("EAA");
  });

  test("passes the gateway's closed codes through unaltered", async () => {
    // INVARIANT: the server fn never rewrites a closed code or invents copy for
    // it — `lib/failure.ts` owns the wording, keyed on the code alone.
    withResources({
      connectWabaWithToken: async () => ({ ok: false, code: "foreign_app", detail: null }),
    });
    const res = await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN } });
    expect(res).toEqual({ ok: true, data: { ok: false, code: "foreign_app", detail: null } });
  });

  test("the audit record carries NO token, and no fragment of one", async () => {
    // THIS TEST EXISTS TO FAIL the moment someone adds a prefix, a suffix, or a
    // length to the audit line. The token is a live credential; an audit log is
    // neither retention-expired nor erasable, so anything derived from it here
    // would be unremovable — and would narrow the search space for whoever
    // reads the log.
    withResources({
      connectWabaWithToken: async () => ({
        ok: true,
        waba_id: "waba-new",
        phone_number_id: "phone-new",
        display_phone_number: "+34600000000",
        connected: [
          { waba_id: "waba-new", phone_number_id: "phone-new", display_phone_number: "+34600000000" },
        ],
        status: "active",
      }),
    });
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN } });
    } finally {
      console.info = original;
    }
    const audit = emitted.find((line) => line.includes('"area":"audit"'));
    expect(audit).toBeDefined();
    expect(audit).toContain('"action":"connect_token"');
    expect(audit).toContain('"wabaId":"waba-new"');
    expect(audit).not.toContain(TOKEN);
    // Not even the first characters of it, which is the shape a "safe prefix"
    // would take.
    expect(audit).not.toContain("EAA");
    expect(audit).not.toContain(String(TOKEN.length));
  });

  test("a refused attempt is audited as a failure, by code, with no token", async () => {
    withResources({
      connectWabaWithToken: async () => ({
        ok: false,
        code: "multiple",
        detail: null,
        candidates: [
          { wabaId: "waba-1", phones: [] },
          { wabaId: "waba-2", phones: [] },
        ],
      }),
    });
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN } });
    } finally {
      console.info = original;
    }
    const audit = emitted.find((line) => line.includes('"area":"audit"'));
    expect(audit).toContain('"outcome":"failed"');
    expect(audit).toContain('"code":"multiple"');
    expect(audit).toContain('"candidates":2');
    expect(audit).not.toContain(TOKEN);
  });

  test("unreachable: missing binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    const res = await connectWithToken({ data: { organizationId: ORG_ID, token: TOKEN } });
    expect(res).toEqual(unreachable(UNCONFIGURED_ERROR));
  });
});

/**
 * eccos-k5a: authorization refusals happen in the identity plane, before any
 * RPC is attempted, so they must NOT come back as "the gateway is unreachable".
 * The boundary decides that from the thrown error's type, and these are the
 * three dead ends an operator actually lands on.
 */
describe("failure classification (authorization vs. transport)", () => {
  /** A signed-in session over a binding that records whether anything reached it. */
  function trackingBinding() {
    const touched = { rpc: false };
    fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
    const touch = <T>(value: T) => async () => {
      touched.rpc = true;
      return value;
    };
    gatewayBinding = {
      getOrganizationAccountLink: touch({ accountId: "account-a", status: "active" }),
      ensureOrganizationAccount: touch({ accountId: "account-a", status: "active" }),
      listAccountResources: touch(resourcesFor("account-a")),
      getStatus: touch(null),
      getSubscriberConfig: touch(null),
    };
    return touched;
  }

  test("zero memberships is reported as an onboarding dead end, not an outage", async () => {
    const touched = trackingBinding();
    fakeMemberships = [];
    const res = await getGatewayStatus();
    expect(res).toEqual({
      ok: false,
      kind: "forbidden",
      reason: "no-organization",
      error: "no organization membership — create or join an organization first",
    });
    expect(touched.rpc).toBe(false);
  });

  test("several memberships and none selected carries the choice to make", async () => {
    const touched = trackingBinding();
    fakeMemberships = [
      { id: "org-fixture", name: "Acme" },
      { id: "org-other", name: "Globex" },
    ];
    const res = await getSubscriberConfig();
    expect(res).toEqual({
      ok: false,
      kind: "forbidden",
      reason: "select-organization",
      error: "select an organization",
      // The remedy travels with the failure: the picker needs the options.
      organizations: [
        { id: "org-fixture", name: "Acme" },
        { id: "org-other", name: "Globex" },
      ],
    });
    expect(touched.rpc).toBe(false);
  });

  test("a role without the action is reported as a permission, not a binding", async () => {
    withResources({
      resubscribe: async () => ({ ok: true, error: null }),
      listInbound: async () => [],
    });
    fakeDeniedActions = new Set(["configure"]);
    const res = await resubscribe({ data: { wabaId: "waba-a" } });
    expect(res).toEqual({
      ok: false,
      kind: "forbidden",
      reason: "missing-permission",
      error: 'missing "configure" permission in this organization',
    });
    // The same session still holds `view`, so the read paths stay open.
    fakeDeniedActions = new Set(["configure"]);
    const readable = await listInbound();
    expect(readable.ok).toBe(true);
  });

  test("a genuine RPC failure still reads as unreachable", async () => {
    withResources({
      getStatus: async () => {
        throw new Error("Durable Object reset");
      },
    });
    const res = await getGatewayStatus();
    expect(res).toEqual(unreachable("Durable Object reset"));
  });
});

describe("setAccountWebhook, setAccountNotices and setAccountHistory", () => {
  /** A gateway holding `url` as the account's target, recording every write. */
  function accountBinding(url: string | null): unknown[][] {
    const writes: unknown[][] = [];
    withResources({
      getAccountWebhook: async () => ({ url, hasSecret: url !== null }),
      setAccountNotices: async (...args: unknown[]) => {
        writes.push(args);
        return args[1];
      },
      setAccountHistory: async (...args: unknown[]) => {
        writes.push(args);
        return args[1];
      },
      setAccountWebhook: async (...args: unknown[]) => {
        writes.push(args);
        return { ok: true, savedAt: 1, changed: true };
      },
    });
    return writes;
  }

  async function audited(run: () => Promise<unknown>): Promise<Record<string, unknown>[]> {
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await run();
    } finally {
      console.info = original;
    }
    return emitted.filter((line) => line.includes('"area":"audit"')).map((line) => JSON.parse(line));
  }

  test("the first target needs no step-up, and its audit line carries neither the URL nor the secret", async () => {
    const writes = accountBinding(null);
    fakeStepUpRefusal = "reauth-required";
    let res: unknown;
    const lines = await audited(async () => {
      res = await setAccountWebhook({ data: { organizationId: ORG_ID, url: "https://hooks.example.com/eccos", secret: "s3cr3t" } });
    });
    expect(res).toEqual({ ok: true, data: { ok: true, savedAt: 1, changed: true } });
    expect(writes).toEqual([[{ url: "https://hooks.example.com/eccos", secret: "s3cr3t" }, "account-a"]]);
    expect(lines).toEqual([
      expect.objectContaining({
        action: "subscriber_config_write",
        accountId: "account-a",
        outcome: "success",
        resource: { scope: "account", target: "set", secret: "set" },
      }),
    ]);
    expect(JSON.stringify(lines)).not.toContain("hooks.example.com");
    expect(JSON.stringify(lines)).not.toContain("s3cr3t");
  });

  for (const reason of ["reauth-required"] as const) {
    test(`changing or removing an existing target is refused for ${reason} before the gateway writes`, async () => {
      const writes = accountBinding("https://old.example.com/hook");
      fakeStepUpRefusal = reason;
      for (const url of ["https://new.example.com/hook", null]) {
        expect(await setAccountWebhook({ data: { organizationId: ORG_ID, url } })).toEqual({ ok: false, kind: "forbidden", reason, error: "step-up required" });
      }
      expect(writes).toEqual([]);
    });
  }

  test("an operator is refused even for the first target", async () => {
    const writes = accountBinding(null);
    fakeDeniedActions = new Set(["configure", "administer", "erase"]);
    expect(await setAccountWebhook({ data: { organizationId: ORG_ID, url: "https://new.example.com/hook" } })).toMatchObject({
      ok: false,
      kind: "forbidden",
      reason: "missing-permission",
    });
    expect(writes).toEqual([]);
  });

  for (const reason of ["reauth-required"] as const) {
    test(`replacing the target a number forwards to is refused for ${reason} before the gateway writes`, async () => {
      const writes: unknown[][] = [];
      withResources({
        getSubscriberConfig: async () => ({ url: "https://old.example.com/hook", hasSecret: false, source: "account" }),
        setSubscriberConfig: async (...args: unknown[]) => {
          writes.push(args);
          return { ok: true, savedAt: 1 };
        },
      });
      fakeStepUpRefusal = reason;
      for (const url of ["https://new.example.com/hook", null]) {
        expect(await setSubscriberConfig({ data: { wabaId: "waba-a", url } })).toEqual({ ok: false, kind: "forbidden", reason, error: "step-up required" });
      }
      expect(writes).toEqual([]);
    });
  }

  describe.each([
    ["notices", setAccountNotices],
    ["history", setAccountHistory],
  ] as const)("the %s write", (preference, write) => {
    test("sends the gateway only the boolean, and audits it without the target", async () => {
      const writes = accountBinding("https://hooks.example.com/eccos");
      const lines = await audited(async () => {
        for (const enabled of [true, false]) {
          const data = { organizationId: ORG_ID, enabled, url: "https://evil.example.com", secret: "s3cr3t" };
          expect(await write({ data })).toEqual({ ok: true, data: enabled });
        }
      });
      expect(writes).toEqual([
        ["account-a", true],
        ["account-a", false],
      ]);
      expect(lines).toEqual(
        ["on", "off"].map((value) =>
          expect.objectContaining({ action: `account_${preference}_write`, accountId: "account-a", outcome: "success", resource: { [preference]: value } }),
        ),
      );
      expect(JSON.stringify(lines)).not.toContain("example.com");
      for (const enabled of [undefined, null, "true", 1]) expect(() => write({ data: { enabled } as never })).toThrow(/boolean/);
    });

    test("takes the role and step-up, also while only a number's own target can exist", async () => {
      const writes = accountBinding(null);
      fakeStepUpRefusal = "reauth-required";
      expect(await write({ data: { organizationId: ORG_ID, enabled: false } })).toMatchObject({ ok: false, kind: "forbidden", reason: "reauth-required" });
      fakeStepUpRefusal = null;
      fakeDeniedActions = new Set(["configure", "administer", "erase"]);
      expect(await write({ data: { organizationId: ORG_ID, enabled: false } })).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
      expect(writes).toEqual([]);
    });
  });

  test("before the first number the checklist reads the account's target", async () => {
    accountBinding("https://hooks.example.com/eccos");
    expect(await hasAccountWebhook()).toBe(true);
    accountBinding(null);
    expect(await hasAccountWebhook()).toBe(false);
  });
});

describe("a write whose page shows another workspace than the session's", () => {
  const TOKEN = `EAAG${"x".repeat(60)}`;
  type Shown = { organizationId?: string };
  const writes: [string, (shown: Shown) => Promise<unknown>][] = [
    ["startConnect", (shown) => startConnect({ data: shown })],
    ["connectWithToken", (shown) => connectWithToken({ data: { token: TOKEN, ...shown } })],
    ["openConnectLink", (shown) => openConnectLink({ data: { fresh: true, ...shown } })],
    ["issueApiKey", (shown) => issueApiKey({ data: shown })],
    ["replayHeldEvents", (shown) => replayHeldEvents({ data: shown })],
    ["startCheckout", (shown) => startCheckout({ data: shown })],
    ["openPortal", (shown) => openPortal({ data: shown })],
    ["setAccountWebhook", (shown) => setAccountWebhook({ data: { url: "https://hooks.example.com/eccos", ...shown } })],
    ["setAccountNotices", (shown) => setAccountNotices({ data: { enabled: true, ...shown } })],
    ["setAccountHistory", (shown) => setAccountHistory({ data: { enabled: true, ...shown } })],
    ["setPlatformReturnOrigin", (shown) => setPlatformReturnOrigin({ data: { origin: null, ...shown } })],
    ["dismissProactiveAlert", (shown) => dismissProactiveAlert({ data: { category: "connect_failed", wabaId: null, raisedAt: 1, ...shown } })],
    ["recordConnectSessionEvent", (shown) => recordConnectSessionEvent({ data: { event: "ERROR", errorCode: "524126", ...shown } })],
  ];

  test.each(writes)("%s changes nothing and asks for a reload, also from a tab that sends no workspace", async (_name, write) => {
    const env = workerEnv as { CREEM_API_KEY?: string; CREEM_WEBHOOK_SECRET?: string; CREEM_PRODUCT_ID?: string };
    Object.assign(env, { CREEM_API_KEY: "creem_test_key", CREEM_WEBHOOK_SECRET: "whsec", CREEM_PRODUCT_ID: "prod_1" });
    const reached: string[] = [];
    const record = (name: string) => async () => void reached.push(name);
    withResources({
      getAccountWebhook: async () => ({ url: "https://old.example.com/eccos", hasSecret: false }),
      getPlatform: async () => ({ returnOrigin: "https://old.example.com" }),
      ...Object.fromEntries(
        ["startConnectForAccountId", "connectWabaWithToken", "getConnectLink", "issueConnectLink", "issueApiKey", "replayHeldEvents", "setAccountWebhook", "setAccountNotices", "setAccountHistory", "setPlatformReturnOrigin", "dismissProactiveAlert", "recordConnectFailure"].map(
          (name) => [name, record(name)],
        ),
      ),
    });
    // Nobody is asked for a code first, only to be refused.
    fakeStepUpRefusal = "reauth-required";
    const fetched = spyOn(globalThis, "fetch");
    try {
      for (const shown of [{ organizationId: "org-other-tab" }, {}]) {
        expect(await write(shown)).toMatchObject({ ok: false, kind: "forbidden", reason: "workspace-changed" });
      }
      expect([reached, fetched.mock.calls]).toEqual([[], []]);
    } finally {
      fetched.mockRestore();
      for (const key of ["CREEM_API_KEY", "CREEM_WEBHOOK_SECRET", "CREEM_PRODUCT_ID"] as const) delete env[key];
    }
  });
});

describe("setPlatformReturnOrigin", () => {
  /** A platform holding `origin`, recording every write. */
  function platformBinding(origin: string | null): unknown[][] {
    const writes: unknown[][] = [];
    withResources({
      getPlatform: async () => ({ returnOrigin: origin }),
      setPlatformReturnOrigin: async (...args: unknown[]) => {
        writes.push(args);
        return args[1];
      },
    });
    return writes;
  }

  async function audited(run: () => Promise<unknown>): Promise<Record<string, unknown>[]> {
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await run();
    } finally {
      console.info = original;
    }
    return emitted.filter((line) => line.includes('"area":"audit"')).map((line) => JSON.parse(line));
  }

  test("reads the platform settings, null for an account that is not a platform", async () => {
    platformBinding("https://app.example.com");
    expect(await getPlatform()).toEqual({ ok: true, data: { returnOrigin: "https://app.example.com" } });
    withResources({ getPlatform: async () => null });
    expect(await getPlatform()).toEqual({ ok: true, data: null });
  });

  test("the first origin needs no step-up, and its audit line does not carry it", async () => {
    const writes = platformBinding(null);
    fakeStepUpRefusal = "reauth-required";
    let res: unknown;
    const lines = await audited(async () => {
      res = await setPlatformReturnOrigin({ data: { organizationId: ORG_ID, origin: " https://app.example.com " } });
    });
    expect(res).toEqual({ ok: true, data: "https://app.example.com" });
    expect(writes).toEqual([["account-a", "https://app.example.com"]]);
    expect(lines).toEqual([
      expect.objectContaining({
        action: "platform_return_origin_write",
        accountId: "account-a",
        outcome: "success",
        resource: { target: "set" },
      }),
    ]);
    expect(JSON.stringify(lines)).not.toContain("app.example.com");
  });

  for (const reason of ["reauth-required"] as const) {
    test(`changing or removing an existing origin is refused for ${reason} before the gateway writes`, async () => {
      const writes = platformBinding("https://old.example.com");
      fakeStepUpRefusal = reason;
      for (const origin of ["https://new.example.com", null]) {
        expect(await setPlatformReturnOrigin({ data: { organizationId: ORG_ID, origin } })).toEqual({ ok: false, kind: "forbidden", reason, error: "step-up required" });
      }
      expect(writes).toEqual([]);
    });
  }

  test("an operator is refused even for the first origin", async () => {
    const writes = platformBinding(null);
    fakeDeniedActions = new Set(["configure", "administer", "erase"]);
    expect(await setPlatformReturnOrigin({ data: { organizationId: ORG_ID, origin: "https://app.example.com" } })).toMatchObject({
      ok: false,
      kind: "forbidden",
      reason: "missing-permission",
    });
    expect(writes).toEqual([]);
  });

  test("a workspace whose platform access was turned off is refused without a write", async () => {
    const writes: unknown[][] = [];
    withResources({
      getPlatform: async () => null,
      setPlatformReturnOrigin: async (...args: unknown[]) => writes.push(args),
    });
    expect(await setPlatformReturnOrigin({ data: { organizationId: ORG_ID, origin: "https://app.example.com" } })).toMatchObject({ ok: false, kind: "forbidden" });
    expect(writes).toEqual([]);
  });

  test("takes only https://host[:port], or null to remove it", () => {
    const long = `https://${"a".repeat(300)}.example.com`;
    for (const origin of ["http://app.example.com", "https://app.example.com/back", "https://u:p@app.example.com", "", 42, long]) {
      expect(() => validateReturnOriginInput({ origin })).toThrow(/origin must be/);
    }
    expect(validateReturnOriginInput({ origin: "https://app.example.com:8443" })).toEqual({ origin: "https://app.example.com:8443" });
    expect(validateReturnOriginInput({ origin: null })).toEqual({ origin: null });
  });
});

// --- Step-up (contract §4/§8) ---

describe("step-up rows of the capability matrix", () => {
  const steppedUp: Array<[string, () => Promise<{ ok: boolean }>]> = [
    ["openConnectLink", () => openConnectLink({ data: { organizationId: ORG_ID, fresh: true } })],
    ["setConversationRetention", () => setConversationRetention({ data: { days: 90, organizationId: ORG_ID } })],
    ["setStorageMode", () => setStorageMode({ data: { mode: "relay", organizationId: ORG_ID } })],
    ["setHealthData", () => setHealthData({ data: { handles: true, days: 30, organizationId: ORG_ID } })],
    ["setHealthData", () => setHealthData({ data: { handles: false, days: null, organizationId: ORG_ID } })],
    ["resubscribe", () => resubscribe({ data: { wabaId: "waba-a" } })],
    ["removeNumber", () => removeNumber({ data: { wabaId: "waba-a" } })],
  ];

  /** A binding where any mutation reaching the gateway is recorded. */
  function mutationBinding(): string[] {
    const reached: string[] = [];
    const record = (name: string) => async () => {
      reached.push(name);
      return { ok: false, code: "fixture" };
    };
    withResources({
      startConnectForAccountId: record("startConnect"),
      exchangeConnectCodeForAccountId: record("exchangeConnectCode"),
      connectWabaWithToken: record("connectWithToken"),
      issueConnectLink: record("openConnectLink"),
      issueApiKey: record("issueApiKey"),
      revokeApiKey: record("revokeApiKey"),
      setConversationRetention: record("setConversationRetention"),
      setStorageMode: record("setStorageMode"),
      setHealthData: record("setHealthData"),
      setSubscriberConfig: record("setSubscriberConfig"),
      resubscribe: record("resubscribe"),
      removeAccountWaba: record("removeNumber"),
      listApiKeys: async () => [],
      getConversationRetention: async () => null,
    });
    return reached;
  }

  for (const reason of ["reauth-required"] as const) {
    test(`${reason} refuses every step-up row before the gateway is reached`, async () => {
      const reached = mutationBinding();
      fakeStepUpRefusal = reason;
      for (const [name, call] of steppedUp) {
        expect([name, await call()]).toEqual([
          name,
          { ok: false, kind: "forbidden", reason, error: "step-up required" },
        ]);
      }
      expect(reached).toEqual([]);
    });
  }

  test("connecting a number needs no step-up, only the admin role", async () => {
    const reached = mutationBinding();
    fakeStepUpRefusal = "reauth-required";
    await startConnect({ data: { organizationId: ORG_ID } });
    await connectWithToken({ data: { organizationId: ORG_ID, token: `EAAG${"x".repeat(60)}` } });
    expect(reached).toEqual(["startConnect", "connectWithToken"]);
  });

  test("the first forwarding target and API keys need no step-up, only the role", async () => {
    const reached = mutationBinding();
    fakeStepUpRefusal = "reauth-required";
    await setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com" } });
    await issueApiKey({ data: { organizationId: ORG_ID } });
    await revokeApiKey({ data: { keyId: "key_a1" } });
    expect(reached).toEqual(["setSubscriberConfig", "issueApiKey", "revokeApiKey"]);
  });

  test("the role still gates the forwarding target and API keys", async () => {
    mutationBinding();
    fakeDeniedActions = new Set(["configure", "administer"]);
    for (const call of [
      () => setSubscriberConfig({ data: { wabaId: "waba-a", url: "https://new.example.com" } }),
      () => issueApiKey({ data: { organizationId: ORG_ID } }),
      () => revokeApiKey({ data: { keyId: "key_a1" } }),
    ]) {
      expect(await call()).toMatchObject({ reason: "missing-permission" });
    }
  });

  test("a role without the action is told so, not asked to step up", async () => {
    mutationBinding();
    fakeStepUpRefusal = "reauth-required";
    fakeDeniedActions = new Set(["configure", "administer", "erase"]);
    for (const [name, call] of steppedUp) {
      expect([name, await call()]).toMatchObject([name, { reason: "missing-permission" }]);
    }
  });

  test("reads never require step-up", async () => {
    mutationBinding();
    fakeStepUpRefusal = "reauth-required";
    expect((await listApiKeys()).ok).toBe(true);
    expect((await getConversationRetention()).ok).toBe(true);
  });

  test("the code exchange asks for no step-up of its own: Meta's code is single-use", async () => {
    // Step-up was settled at startConnect, which issued the account-bound state
    // this call must present. Refusing here would burn the code for nothing.
    const reached = mutationBinding();
    fakeStepUpRefusal = "reauth-required";
    await exchangeConnectCode({ data: { code: "code", state: "state" } });
    expect(reached).toEqual(["exchangeConnectCode"]);
  });

  test("a stepped-up session reaches the gateway", async () => {
    const reached = mutationBinding();
    for (const [, call] of steppedUp) await call();
    expect(reached).toEqual(steppedUp.map(([name]) => name));
  });
});

// --- API keys (routes/settings.tsx) ---

describe("listApiKeys / issueApiKey / revokeApiKey (Settings, API keys)", () => {
  const RAW_KEY = "ek_rawsecretvalue_never_logged";

  function keyBinding(calls: unknown[][]) {
    withResources({
      listApiKeys: async (...args: unknown[]) => {
        calls.push(["list", ...args]);
        return [{ keyId: "key_a1", label: "prod", createdAt: 1, revokedAt: null }];
      },
      issueApiKey: async (...args: unknown[]) => {
        calls.push(["issue", ...args]);
        return { keyId: "key_new", apiKey: RAW_KEY };
      },
      revokeApiKey: async (...args: unknown[]) => {
        calls.push(["revoke", ...args]);
        return true;
      },
    });
  }

  test("every call is scoped to the session's account, never a browser-supplied one", async () => {
    const calls: unknown[][] = [];
    keyBinding(calls);
    expect(await listApiKeys()).toMatchObject({ ok: true, data: [{ keyId: "key_a1" }] });
    expect(await issueApiKey({ data: { organizationId: ORG_ID, label: " prod ", accountId: "account-b" } })).toEqual({
      ok: true,
      data: { keyId: "key_new", apiKey: RAW_KEY },
    });
    expect(await revokeApiKey({ data: { keyId: "key_a1", accountId: "account-b" } })).toEqual({
      ok: true,
      data: true,
    });
    expect(calls).toEqual([
      ["list", "account-a"],
      ["issue", "account-a", "prod"],
      ["revoke", "account-a", "key_a1"],
    ]);
  });

  test("requires administer: an admin-less role is refused and the binding is never touched", async () => {
    const calls: unknown[][] = [];
    keyBinding(calls);
    fakeDeniedActions = new Set(["administer", "erase"]);
    for (const res of [
      await listApiKeys(),
      await issueApiKey({ data: { organizationId: ORG_ID } }),
      await revokeApiKey({ data: { keyId: "key_a1" } }),
    ]) {
      expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    }
    expect(calls).toEqual([]);
  });

  test("fails closed without a session", async () => {
    const calls: unknown[][] = [];
    keyBinding(calls);
    fakeSessionHeaders = null;
    expect(await issueApiKey({ data: { organizationId: ORG_ID } })).toMatchObject({ ok: false, kind: "unauthenticated" });
    expect(calls).toEqual([]);
  });

  test("audits issue and revoke by key id, and never writes the raw key", async () => {
    keyBinding([]);
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await issueApiKey({ data: { organizationId: ORG_ID, label: "prod" } });
      await revokeApiKey({ data: { keyId: "key_a1" } });
    } finally {
      console.info = original;
    }
    const audits = emitted.filter((line) => line.includes('"area":"audit"'));
    expect(audits).toHaveLength(2);
    expect(audits[0]).toContain('"action":"api_key_issue"');
    expect(audits[0]).toContain('"keyId":"key_new"');
    expect(audits[1]).toContain('"action":"api_key_revoke"');
    expect(audits[1]).toContain('"keyId":"key_a1"');
    for (const line of emitted) expect(line).not.toContain(RAW_KEY);
  });

  test("the validators refuse malformed input", () => {
    expect(validateIssueKeyInput({})).toEqual({});
    expect(validateIssueKeyInput({ label: "   " })).toEqual({});
    expect(() => validateIssueKeyInput({ label: 7 })).toThrow();
    expect(() => validateIssueKeyInput({ label: "x".repeat(201) })).toThrow();
    expect(validateRevokeKeyInput({ keyId: "key_abc123" })).toEqual({ keyId: "key_abc123" });
    expect(() => validateRevokeKeyInput({ keyId: "key_../x" })).toThrow();
    expect(() => validateRevokeKeyInput({})).toThrow();
  });
});

describe("openConnectLink (Numbers, connection link)", () => {
  const TOKEN = "0123456789abcdef.rawsecretvalue_never_logged";
  const LIVE = { state: "opened", expiresAt: 9, connectedPhone: null, creatorUserId: "user-1" };
  /** The auth D1 as `linkPeople` reads it: whether the link's creator is still an admin. */
  let creatorRole: string | null = "owner";
  beforeEach(() => {
    creatorRole = "owner";
    // D1-shaped enough for the auth instance built beside it, which the mocked seam never queries.
    workerEnv.DB = {
      batch: async () => [],
      exec: async () => ({}),
      prepare: () => ({
        bind: () => ({
          first: async () =>
            creatorRole ? { inviter: "Op", email: "op@corp.test", workspace: "Acme", role: creatorRole } : null,
        }),
      }),
    };
  });
  afterEach(() => {
    workerEnv.DB = undefined;
  });

  function linkBinding(calls: unknown[][], current: unknown) {
    withResources({
      getConnectLink: async (...args: unknown[]) => {
        calls.push(["get", ...args]);
        return current;
      },
      issueConnectLink: async (...args: unknown[]) => {
        calls.push(["issue", ...args]);
        return { token: TOKEN, expiresAt: 7 };
      },
    });
  }

  test("makes the first link for the session's account and creator, with the token in the fragment", async () => {
    const calls: unknown[][] = [];
    linkBinding(calls, null);
    expect(await openConnectLink({ data: { organizationId: ORG_ID, fresh: false, accountId: "account-b" } })).toEqual({
      ok: true,
      data: {
        link: { state: "pending", expiresAt: 7, connectedPhone: null, creatorUserId: "user-1" },
        url: `http://localhost:3000/connect#${TOKEN}`,
      },
    });
    expect(calls).toEqual([
      ["get", "account-a"],
      ["issue", "account-a", "user-1", false],
    ]);
  });

  test("leaves a live or used link alone, and cannot show its address again", async () => {
    for (const current of [LIVE, { ...LIVE, state: "connected", connectedPhone: "+34 600" }]) {
      const calls: unknown[][] = [];
      linkBinding(calls, current);
      expect(await openConnectLink({ data: { organizationId: ORG_ID, fresh: false } })).toEqual({ ok: true, data: { link: current, url: null } });
      expect(calls).toEqual([["get", "account-a"]]);
    }
  });

  test("replaces an expired link, and any link when asked for a new one", async () => {
    const expired: unknown[][] = [];
    linkBinding(expired, { ...LIVE, state: "expired" });
    expect(await openConnectLink({ data: { organizationId: ORG_ID, fresh: false } })).toMatchObject({ ok: true, data: { url: expect.any(String) } });
    expect(expired.map((call) => call[0])).toEqual(["get", "issue"]);

    const fresh: unknown[][] = [];
    linkBinding(fresh, LIVE);
    await openConnectLink({ data: { organizationId: ORG_ID, fresh: true } });
    expect(fresh).toEqual([["issue", "account-a", "user-1", true]]);
  });

  test("reading the link's status needs no step-up; making one does", async () => {
    fakeStepUpRefusal = "reauth-required";
    const read: unknown[][] = [];
    linkBinding(read, LIVE);
    expect(await openConnectLink({ data: { organizationId: ORG_ID, fresh: false } })).toEqual({ ok: true, data: { link: LIVE, url: null } });

    const made: unknown[][] = [];
    linkBinding(made, null);
    expect(await openConnectLink({ data: { organizationId: ORG_ID, fresh: false } })).toMatchObject({ ok: false, reason: "reauth-required" });
    expect(made).toEqual([["get", "account-a"]]);
  });

  test("a link another dialog made in the same moment is shown, not replaced", async () => {
    let current: unknown = null;
    withResources({
      getConnectLink: async () => current,
      issueConnectLink: async () => {
        current = LIVE;
        return "exists";
      },
    });
    expect(await openConnectLink({ data: { organizationId: ORG_ID, fresh: false } })).toEqual({ ok: true, data: { link: LIVE, url: null } });
  });

  test("replaces a live link whose creator may no longer connect: it resolves for nobody", async () => {
    for (const role of ["operator", null]) {
      const calls: unknown[][] = [];
      linkBinding(calls, { ...LIVE, creatorUserId: "user-gone" });
      creatorRole = role;
      expect(await openConnectLink({ data: { organizationId: ORG_ID, fresh: false } })).toMatchObject({
        ok: true,
        data: { link: { state: "pending", creatorUserId: "user-1" }, url: expect.any(String) },
      });
      expect(calls.map((call) => call[0])).toEqual(["get", "issue"]);
    }
  });

  test("requires administer, and never writes the token to a log", async () => {
    const calls: unknown[][] = [];
    linkBinding(calls, null);
    fakeDeniedActions = new Set(["administer", "erase"]);
    expect(await openConnectLink({ data: { organizationId: ORG_ID, fresh: true } })).toMatchObject({ ok: false, kind: "forbidden" });
    expect(calls).toEqual([]);

    fakeDeniedActions = new Set();
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await openConnectLink({ data: { organizationId: ORG_ID, fresh: true } });
    } finally {
      console.info = original;
    }
    expect(emitted.filter((line) => line.includes('"action":"connect_link_issue"'))).toHaveLength(1);
    for (const line of emitted) expect(line).not.toContain("rawsecretvalue");
  });
});

describe("getConversationRetention / setConversationRetention (Settings, conversation history)", () => {
  function retentionBinding(calls: unknown[][], stored: number | null = null) {
    withResources({
      getConversationRetention: async (...args: unknown[]) => {
        calls.push(["get", ...args]);
        return stored;
      },
      setConversationRetention: async (...args: unknown[]) => {
        calls.push(["set", ...args]);
        return args[1] as number | null;
      },
    });
  }

  test("reads null (keep forever) by default and is scoped to the session's account", async () => {
    const calls: unknown[][] = [];
    retentionBinding(calls);
    expect(await getConversationRetention()).toEqual({ ok: true, data: null });
    expect(calls).toEqual([["get", "account-a"]]);
  });

  test("sets a window and forever, always on the session's account", async () => {
    const calls: unknown[][] = [];
    retentionBinding(calls);
    expect(await setConversationRetention({ data: { days: 90, organizationId: ORG_ID, accountId: "account-b" } })).toEqual({
      ok: true,
      data: 90,
    });
    expect(await setConversationRetention({ data: { days: null, organizationId: ORG_ID } })).toEqual({ ok: true, data: null });
    expect(calls).toEqual([
      ["set", "account-a", 90],
      ["set", "account-a", null],
    ]);
  });

  test("requires administer: an admin-less role is refused and the binding is never touched", async () => {
    const calls: unknown[][] = [];
    retentionBinding(calls);
    fakeDeniedActions = new Set(["administer"]);
    expect(await getConversationRetention()).toMatchObject({
      ok: false,
      kind: "forbidden",
      reason: "missing-permission",
    });
    expect(await setConversationRetention({ data: { days: 30, organizationId: ORG_ID } })).toMatchObject({
      ok: false,
      kind: "forbidden",
      reason: "missing-permission",
    });
    expect(calls).toEqual([]);
  });

  test("a page of another workspace changes no window, and the refusal is audited", async () => {
    const calls: unknown[][] = [];
    retentionBinding(calls);
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      expect(await setConversationRetention({ data: { days: 30, organizationId: "org-other-tab" } })).toMatchObject({
        ok: false,
        kind: "forbidden",
        reason: "workspace-changed",
      });
    } finally {
      console.info = original;
    }
    expect(calls).toEqual([]);
    expect(emitted.map((line) => JSON.parse(line)).filter((line) => line.area === "audit")).toMatchObject([
      { action: "conversation_retention_set", organizationId: ORG_ID, resource: { days: 30 }, outcome: "denied", detail: "workspace-changed" },
    ]);
  });

  test("audits a change with the stored window, and nothing about the conversations", async () => {
    retentionBinding([]);
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await setConversationRetention({ data: { days: 365, organizationId: ORG_ID } });
    } finally {
      console.info = original;
    }
    const audits = emitted.filter((line) => line.includes('"area":"audit"'));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toContain('"action":"conversation_retention_set"');
    expect(audits[0]).toContain('"days":365');
  });

  test("the validator accepts null and whole days from 30 to 3650 with the workspace on screen, and refuses the rest", () => {
    const organizationId = ORG_ID;
    for (const days of [null, 30, 3650]) expect(validateRetentionInput({ days, organizationId })).toEqual({ days, organizationId });
    for (const days of [undefined, "90", 29, 3651, 90.5, Number.NaN]) {
      expect(() => validateRetentionInput({ days, organizationId })).toThrow();
    }
    for (const shown of [undefined, null, ""]) expect(() => validateRetentionInput({ days: 30, organizationId: shown })).toThrow();
  });
});

describe("getStorageMode / previewStorageMode / setStorageMode (Settings, message storage)", () => {
  /** `own`: each WABA's own forwarding target. */
  function storageBinding(calls: unknown[][], opts: { account?: string | null; own?: (string | null)[] } = {}) {
    const wabas = (opts.own ?? []).map((_, i) => wabaFixture("account-a", `waba-${i}`));
    withResources({
      listAccountResources: async () => ({ account: { accountId: "account-a", name: "A" }, keys: [], wabas, phones: [] }),
      getStorageMode: async (...args: unknown[]) => {
        calls.push(["get", ...args]);
        return { mode: "relay", purge: "pending" };
      },
      previewStorageMode: async (...args: unknown[]) => {
        calls.push(["preview", ...args]);
        return { scheduledSends: 3, runningBroadcasts: 1 };
      },
      setStorageMode: async (...args: unknown[]) => {
        calls.push(["set", ...args]);
        return { mode: args[1], purge: "done" };
      },
      getAccountWebhook: async () => ({ url: opts.account ?? null, hasSecret: false }),
      getSubscriberConfig: async (wabaId: unknown) => ({
        url: opts.own?.[Number(String(wabaId).slice("waba-".length))] ?? opts.account ?? null,
        hasSecret: false,
        lastForward: null,
      }),
    });
  }

  test("the owner turns it on and off, always on the session's account, and each change is audited", async () => {
    const calls: unknown[][] = [];
    storageBinding(calls);
    actAs("owner");
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      expect(await setStorageMode({ data: { mode: "relay", organizationId: ORG_ID, accountId: "account-b" } })).toEqual({
        ok: true,
        data: { mode: "relay", purge: "done" },
      });
      expect(await setStorageMode({ data: { mode: "full", organizationId: ORG_ID } })).toEqual({ ok: true, data: { mode: "full", purge: "done" } });
    } finally {
      console.info = original;
    }
    expect(calls).toEqual([
      ["set", "account-a", "relay"],
      ["set", "account-a", "full"],
    ]);
    const audits = emitted.map((line) => JSON.parse(line)).filter((line) => line.area === "audit");
    expect(audits).toMatchObject([
      { action: "storage_mode_set", accountId: "account-a", actorUserId: "user-1", resource: { mode: "relay" }, outcome: "success" },
      { action: "storage_mode_set", accountId: "account-a", actorUserId: "user-1", resource: { mode: "full" }, outcome: "success" },
    ]);
  });

  test.each(["admin", "operator", "viewer"])("a role below owner is refused the change and its preview: %s", async (role) => {
    const calls: unknown[][] = [];
    storageBinding(calls);
    actAs(role);
    for (const call of [
      () => setStorageMode({ data: { mode: "relay", organizationId: ORG_ID } }),
      () => setStorageMode({ data: { mode: "full", organizationId: ORG_ID } }),
      () => previewStorageMode({ data: { organizationId: ORG_ID } }),
    ]) {
      expect(await call()).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    }
    expect(calls).toEqual([]);
  });

  test.each([
    ["owner", true],
    ["owner,admin", true],
    ["admin", false],
    ["operator", false],
    ["viewer", false],
  ])("every role reads the mode, and whether it may change it: %s", async (role, canChange) => {
    storageBinding([]);
    actAs(role);
    fakeStepUpRefusal = "reauth-required";
    expect(await getStorageMode()).toEqual({ ok: true, data: { mode: "relay", purge: "pending", canChange } });
  });

  test.each([
    ["no number and no workspace target", { own: [] }, true],
    ["a workspace target", { account: "https://a.example", own: [null, null] }, false],
    ["a workspace target before any number", { account: "https://a.example", own: [] }, false],
    ["every number with its own", { own: ["https://a.example", "https://b.example"] }, false],
    ["one number without any", { own: ["https://a.example", null] }, true],
  ])("the preview counts what would stop and warns when messages would be kept nowhere: %s", async (_name, opts, noWebhook) => {
    storageBinding([], opts);
    expect(await previewStorageMode({ data: { organizationId: ORG_ID } })).toEqual({ ok: true, data: { scheduledSends: 3, runningBroadcasts: 1, noWebhook } });
  });

  test("a webhook that cannot be read fails the preview rather than say there is one", async () => {
    storageBinding([], { own: [null] });
    (gatewayBinding as Binding).getSubscriberConfig = async () => {
      throw new Error("down");
    };
    expect(await previewStorageMode({ data: { organizationId: ORG_ID } })).toMatchObject({ ok: false, kind: "unreachable" });
  });

  test("a page of another workspace is refused its preview and its change, and the refusal is audited", async () => {
    const calls: unknown[][] = [];
    storageBinding(calls);
    actAs("owner");
    const refusal = { ok: false, kind: "forbidden", reason: "workspace-changed" };
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      expect(await previewStorageMode({ data: { organizationId: "org-other-tab" } })).toMatchObject(refusal);
      expect(await setStorageMode({ data: { mode: "relay", organizationId: "org-other-tab" } })).toMatchObject(refusal);
    } finally {
      console.info = original;
    }
    expect(calls).toEqual([]);
    const audits = emitted.map((line) => JSON.parse(line)).filter((line) => line.area === "audit");
    expect(audits).toMatchObject([
      { action: "storage_mode_set", organizationId: ORG_ID, resource: { mode: "relay" }, outcome: "denied", detail: "workspace-changed" },
    ]);
  });

  test("a change that fails is audited as failed", async () => {
    storageBinding([]);
    (gatewayBinding as Binding).setStorageMode = async () => {
      throw new Error("down");
    };
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      expect(await setStorageMode({ data: { mode: "relay", organizationId: ORG_ID } })).toMatchObject({ ok: false, kind: "unreachable" });
    } finally {
      console.info = original;
    }
    expect(emitted.join()).toContain('"outcome":"failed"');
  });

  test("the validator takes only the two modes, and the workspace on screen", () => {
    const organizationId = ORG_ID;
    expect(validateStorageModeInput({ mode: "full", organizationId })).toEqual({ mode: "full", organizationId });
    for (const mode of [undefined, null, "", "none", true]) expect(() => validateStorageModeInput({ mode, organizationId })).toThrow();
    for (const shown of [undefined, null, ""]) expect(() => validateStorageModeInput({ mode: "full", organizationId: shown })).toThrow();
  });
});

describe("getHealthData / setHealthData (Settings, health data)", () => {
  const answer = { handles: true, userId: "user-owner", at: 1_760_000_000_000 };
  function healthBinding(calls: unknown[][], set: () => Promise<unknown> = async () => ({ retentionDays: 30 })) {
    withResources({
      getHealthData: async (...args: unknown[]) => {
        calls.push(["get", ...args]);
        return { healthNumber: true, answer, needsWindow: false };
      },
      setHealthData: async (...args: unknown[]) => {
        calls.push(["set", ...args]);
        return set();
      },
      setConversationRetention: set,
      setStorageMode: set,
    });
  }
  const yes = (over: object = {}) => setHealthData({ data: { handles: true, days: 30, organizationId: ORG_ID, ...over } });
  const limit = async () => {
    throw new Error(HEALTH_DATA_LIMIT);
  };
  async function audited(run: () => Promise<unknown>) {
    const emitted: string[] = [];
    const original = console.info;
    console.info = (line: string) => {
      emitted.push(String(line));
    };
    try {
      await run();
    } finally {
      console.info = original;
    }
    return emitted.map((line) => JSON.parse(line)).filter((line) => line.area === "audit");
  }

  test("an owner answers for the session's account, under their own id, and each answer is audited", async () => {
    const calls: unknown[][] = [];
    healthBinding(calls);
    actAs("owner");
    const audits = await audited(async () => {
      expect(await yes({ accountId: "account-b", userId: "somebody-else" })).toEqual({ ok: true, data: { retentionDays: 30 } });
      await yes({ handles: false, days: null });
    });
    expect(calls).toEqual([
      ["set", "account-a", { handles: true, userId: "user-1", retentionDays: 30 }],
      ["set", "account-a", { handles: false, userId: "user-1", retentionDays: null }],
    ]);
    expect(audits).toMatchObject([
      { action: "health_data_set", accountId: "account-a", actorUserId: "user-1", resource: { handles: true, days: 30 }, outcome: "success" },
      { action: "health_data_set", accountId: "account-a", actorUserId: "user-1", resource: { handles: false, days: 30 }, outcome: "success" },
    ]);
  });

  test.each(["admin", "operator", "viewer"])("a role below owner reads the answer and is refused giving one: %s", async (role) => {
    const calls: unknown[][] = [];
    healthBinding(calls);
    actAs(role);
    for (const handles of [true, false]) {
      expect(await yes({ handles })).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    }
    expect(calls).toEqual([]);
    expect(await getHealthData()).toMatchObject({ ok: true, data: { canAnswer: false } });
  });

  test("the browser gets the answer and when, not who gave it", async () => {
    healthBinding([]);
    actAs("owner");
    expect(await getHealthData()).toEqual({
      ok: true,
      data: { healthNumber: true, answer: { handles: true, at: answer.at }, needsWindow: false, canAnswer: true, viewer: "user-1" },
    });
  });

  test("a page of another workspace is refused, and the refusal is audited", async () => {
    const calls: unknown[][] = [];
    healthBinding(calls);
    actAs("owner");
    const audits = await audited(async () => {
      expect(await yes({ organizationId: "org-other-tab" })).toMatchObject({ ok: false, kind: "forbidden", reason: "workspace-changed" });
    });
    expect(calls).toEqual([]);
    expect(audits).toMatchObject([{ action: "health_data_set", organizationId: ORG_ID, outcome: "denied", detail: "workspace-changed" }]);
  });

  test("the gateway's limit comes back as its code from every change it refuses, and is audited as denied", async () => {
    healthBinding([], limit);
    actAs("owner");
    const refusal = { ok: false, kind: "forbidden", code: HEALTH_DATA_LIMIT, error: HEALTH_DATA_LIMIT };
    const audits = await audited(async () => {
      expect(await yes()).toEqual(refusal);
      expect(await setStorageMode({ data: { mode: "full", organizationId: ORG_ID } })).toEqual(refusal);
      expect(await setConversationRetention({ data: { days: 365, organizationId: ORG_ID } })).toEqual(refusal);
    });
    expect(audits).toMatchObject([
      { action: "health_data_set", outcome: "denied", detail: HEALTH_DATA_LIMIT },
      { action: "storage_mode_set", outcome: "denied", detail: HEALTH_DATA_LIMIT },
    ]);
  });

  test("an answer that fails is audited as failed", async () => {
    healthBinding([], async () => {
      throw new Error("down");
    });
    actAs("owner");
    const audits = await audited(async () => {
      expect(await yes()).toMatchObject({ ok: false, kind: "unreachable" });
    });
    expect(audits).toMatchObject([{ action: "health_data_set", outcome: "failed" }]);
  });

  test("a gateway without the methods fails the read instead of throwing", async () => {
    withResources({});
    actAs("owner");
    expect(await getHealthData()).toMatchObject({ ok: false, kind: "unreachable" });
  });

  test("who has no two-factor is for owners and admins", async () => {
    withResources({});
    for (const role of ["operator", "viewer"]) {
      actAs(role);
      expect(await getMembersWithoutTwoFactor()).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    }
  });

  test("the validator takes yes or no, the offered windows or none, and the workspace on screen", () => {
    const organizationId = ORG_ID;
    for (const days of [null, 30, 60, 90]) expect(validateHealthDataInput({ handles: true, days, organizationId })).toEqual({ handles: true, days, organizationId });
    for (const handles of [undefined, null, "yes", 1]) expect(() => validateHealthDataInput({ handles, days: null, organizationId })).toThrow();
    for (const days of [undefined, 29, 91, 365, "30"]) expect(() => validateHealthDataInput({ handles: true, days, organizationId })).toThrow();
    expect(() => validateHealthDataInput({ handles: true, days: 30 })).toThrow();
  });
});

// --- Conversations view (routes/conversations.tsx) ---

describe("listConversations / getConversation (Conversations view)", () => {
  test("reads the selected WABA, forwarding the page cursor unchanged", async () => {
    const listArgs: unknown[] = [];
    const threadArgs: unknown[] = [];
    withResources({
      listConversations: async (...args: unknown[]) => {
        listArgs.push(...args);
        return { items: [], nextCursor: "MTIzOjQ1Ng==" };
      },
      getConversation: async (...args: unknown[]) => {
        threadArgs.push(...args);
        return { items: [], nextCursor: null };
      },
    });

    const list = await listConversations({ data: { limit: 50, cursor: "MTIzOjQ1Ng==" } });
    expect(list.ok).toBe(true);
    expect(listArgs).toEqual([{ limit: 50, cursor: "MTIzOjQ1Ng==", wabaId: "waba-a" }, "account-a"]);

    const thread = await getConversation({ data: { waId: "15550100001", limit: 50 } });
    expect(thread.ok).toBe(true);
    expect(threadArgs).toEqual([{ waId: "15550100001", limit: 50, wabaId: "waba-a" }, "account-a"]);
  });

  test("opening a thread is one gateway read that carries the page, the name and the reply line", async () => {
    const calls: string[] = [];
    const view = {
      page: { items: [], nextCursor: null },
      contactName: "Ana",
      reply: { phoneNumberId: "PN1", lastInboundAt: 1000 },
    };
    withResources({
      getThreadView: async (opts: unknown, account: unknown) => {
        calls.push(JSON.stringify([opts, account]));
        return view;
      },
      getConversation: async () => {
        calls.push("getConversation");
        return { items: [], nextCursor: null };
      },
      listConversations: async () => {
        calls.push("listConversations");
        return { items: [], nextCursor: null };
      },
    });

    const { prefetchThread, useThread } = await import("../src/hooks/use-thread?real-module");
    expect(typeof useThread).toBe("function");
    prefetchThread("waba-a", "15550100001");
    prefetchThread("waba-a", "15550100001");
    for (let n = 0; n < 50 && calls.length === 0; n++) await new Promise((resolve) => setTimeout(resolve, 5));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toEqual([JSON.stringify([{ waId: "15550100001", limit: 50, wabaId: "waba-a" }, "account-a"])]);

    const direct = await getThreadView({ data: { waId: "15550100001", limit: 50 } });
    expect(direct).toMatchObject({ ok: true, data: view });
  });

  test("a WABA the account does not own reads the account's own, never another's", async () => {
    const seen: unknown[] = [];
    withResources({
      listConversations: async (opts: { wabaId: string }) => {
        seen.push(opts.wabaId);
        return { items: [], nextCursor: null };
      },
    });
    const res = await listConversations({ data: { wabaId: "waba-foreign" } });
    expect(res.ok).toBe(true);
    expect(seen).toEqual(["waba-a"]);
  });

  test("gateway unreachable is surfaced as { ok: false }, like every log view", async () => {
    withResources({
      listConversations: async () => {
        throw new Error("boom");
      },
    });
    expect(await listConversations({ data: {} })).toEqual(unreachable("boom"));
  });

  test("missing binding yields the graceful error shape", async () => {
    withResources({});
    gatewayBinding = undefined;
    expect(await getConversation({ data: { waId: "15550100001" } })).toEqual(unreachable(UNCONFIGURED_ERROR));
  });

  test("the validators refuse a malformed number, cursor or limit before any RPC", () => {
    expect(validateConversationInput({ waId: "+1 (555) 010-0001" })).toEqual({ waId: "15550100001" });
    expect(validateConversationInput({ waId: "US.13491208655302741918" })).toEqual({ waId: "US.13491208655302741918" });
    expect(() => validateConversationInput({})).toThrow(/waId must be a phone number or a BSUID/);
    expect(() => validateConversationInput({ waId: "abc" })).toThrow(/waId must be a phone number or a BSUID/);
    expect(() => validateConversationInput({ waId: "15550100001", cursor: "../etc" })).toThrow(/cursor/);
    expect(() => validateConversationListInput({ limit: 0 })).toThrow(/limit/);
    expect(validateConversationListInput(undefined)).toBeUndefined();
  });

  test("the inbox search is trimmed, omitted when blank, and capped at 100 characters", () => {
    expect(validateConversationListInput({ q: "  Ana  " })).toEqual({ q: "Ana" });
    expect(validateConversationListInput({ q: "   " })).toEqual({});
    expect(validateConversationListInput({ q: "x".repeat(100) })).toEqual({ q: "x".repeat(100) });
    expect(() => validateConversationListInput({ q: "x".repeat(101) })).toThrow(/q must be at most 100/);
    expect(() => validateConversationListInput({ q: 42 })).toThrow(/q must be a string/);
  });

  test("markConversation takes a phone number or BSUID and a strict boolean", () => {
    expect(validateMarkConversationInput({ waId: "+1 (555) 010-0001", read: true, wabaId: "waba-a" })).toEqual({
      wabaId: "waba-a",
      waId: "15550100001",
      read: true,
    });
    expect(validateMarkConversationInput({ waId: "US.13491208655302741918", read: false, wabaId: "waba-a" })).toEqual({
      wabaId: "waba-a",
      waId: "US.13491208655302741918",
      read: false,
    });
    expect(() => validateMarkConversationInput({ waId: "15550100001", read: true })).toThrow(/wabaId is required/);
    expect(() => validateMarkConversationInput({ wabaId: "waba-a", waId: "abc", read: true })).toThrow(/waId must be/);
    expect(() => validateMarkConversationInput({ wabaId: "waba-a", waId: "15550100001", read: "yes" })).toThrow(/read must be true or false/);
    expect(() => validateMarkConversationInput({ wabaId: "waba-a", waId: "15550100001" })).toThrow(/read must be true or false/);
  });

  test("marking a conversation is an operator's act: a viewer is refused before the gateway is touched", async () => {
    let called = false;
    withResources({
      markConversation: async () => {
        called = true;
        return { scope: {}, data: undefined };
      },
    });
    fakeDeniedActions = new Set(["operate"]);
    expect(await markConversation({ data: { waId: "15550100001", read: true, wabaId: "waba-a" } })).toMatchObject({
      ok: false,
      kind: "forbidden",
    });
    expect(called).toBe(false);
  });

  test("an operator marks a conversation read through the gateway", async () => {
    const seen: unknown[] = [];
    withResources({
      markConversation: async (...args: unknown[]) => {
        seen.push(args);
        return { scope: {}, data: undefined };
      },
    });
    expect(await markConversation({ data: { waId: "15550100001", read: false, wabaId: "waba-a" } })).toEqual({
      ok: true,
      data: undefined,
    });
    expect(seen).toEqual([[{ organizationId: ORG_ID, wabaId: "waba-a", rejectUnknown: true, mode: undefined }, { waId: "15550100001", read: false }]]);
  });
});

describe("validateSendTextInput and validateSendReactionInput (quotes and reactions)", () => {
  const TEXT = { wabaId: "waba-a", phoneNumberId: "phone-a", to: "34600111222", text: "Hola" };
  const REACTION = { wabaId: "waba-a", phoneNumberId: "phone-a", to: "34600111222", messageId: "wamid.IN1", emoji: "👍" };

  test("a reply carries the quoted message id, trimmed; a plain send carries none", () => {
    expect(validateSendTextInput({ ...TEXT, replyToMessageId: " wamid.HBgL+/=_:-1 " })).toEqual({
      ...TEXT,
      replyToMessageId: "wamid.HBgL+/=_:-1",
    });
    expect(validateSendTextInput(TEXT)).not.toHaveProperty("replyToMessageId");
  });

  test("passes a test send's source and refuses any other", () => {
    expect(validateSendTextInput({ ...TEXT, source: "console_test" })).toEqual({ ...TEXT, source: "console_test" });
    expect(validateSendTextInput(TEXT)).not.toHaveProperty("source");
    expect(() => validateSendTextInput({ ...TEXT, source: "api" })).toThrow(/invalid source/);
    expect(() => validateSendTextInput({ ...TEXT, source: "mcp" })).toThrow(/invalid source/);
  });

  test("refuses a quoted id that is malformed, too long, or blank", () => {
    expect(() => validateSendTextInput({ ...TEXT, replyToMessageId: "wamid 1" })).toThrow(/valid message id/);
    expect(() => validateSendTextInput({ ...TEXT, replyToMessageId: "x".repeat(257) })).toThrow(/valid message id/);
    expect(() => validateSendTextInput({ ...TEXT, replyToMessageId: "   " })).toThrow(/valid message id/);
    expect(() => validateSendTextInput({ ...TEXT, replyToMessageId: 42 })).toThrow(/valid message id/);
  });

  test("passes a well-formed reaction through, with the emoji as typed", () => {
    expect(validateSendReactionInput(REACTION)).toEqual(REACTION);
    expect(validateSendReactionInput({ ...REACTION, emoji: "👨‍👩‍👧" }).emoji).toBe("👨‍👩‍👧");
    expect(validateSendReactionInput({ ...REACTION, emoji: "🇪🇸" }).emoji).toBe("🇪🇸");
  });

  test("accepts an empty emoji, which removes the reaction", () => {
    expect(validateSendReactionInput({ ...REACTION, emoji: "" }).emoji).toBe("");
  });

  test("refuses two emoji, an emoji with a word, or an emoji past 32 code units", () => {
    expect(() => validateSendReactionInput({ ...REACTION, emoji: "👍👍" })).toThrow(/one emoji/);
    expect(() => validateSendReactionInput({ ...REACTION, emoji: "ok" })).toThrow(/one emoji/);
    expect(() => validateSendReactionInput({ ...REACTION, emoji: "👍".repeat(17) })).toThrow(/one emoji/);
    expect(() => validateSendReactionInput({ ...REACTION, emoji: 1 })).toThrow(/must be a string/);
  });

  test("refuses a bad message id, and keeps the sendText recipient and WABA rules", () => {
    expect(() => validateSendReactionInput({ ...REACTION, messageId: "" })).toThrow(/messageId is required/);
    expect(() => validateSendReactionInput({ ...REACTION, messageId: "wamid 1" })).toThrow(/messageId is required/);
    expect(() => validateSendReactionInput({ ...REACTION, to: "not-a-number" })).toThrow(/international format/);
    expect(() => validateSendReactionInput({ ...REACTION, wabaId: undefined })).toThrow(/wabaId is required/);
    expect(() => validateSendReactionInput({ ...REACTION, idempotencyKey: "short" })).toThrow(/idempotency/);
  });
});

describe("the conversation composer's server functions", () => {
  const TEXT = { wabaId: "waba-a", phoneNumberId: "phone-a", to: "34600111222", text: "Hola" };
  const REACTION = { wabaId: "waba-a", phoneNumberId: "phone-a", to: "34600111222", messageId: "wamid.IN1", emoji: "👍" };

  test("a viewer may not send free text: refused as forbidden, and the binding is never touched", async () => {
    let called = false;
    withResources({
      sendText: async () => {
        called = true;
        return { ok: true, messageId: "wamid.SENT" };
      },
    });
    fakeDeniedActions = new Set(["operate"]);
    const res = await sendText({ data: TEXT });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("a viewer may not react: refused as forbidden, and the binding is never touched", async () => {
    let called = false;
    withResources({
      sendReaction: async () => {
        called = true;
        return { ok: true, messageId: "wamid.REACT" };
      },
    });
    fakeDeniedActions = new Set(["operate"]);
    const res = await sendReaction({ data: REACTION });
    expect(res).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(called).toBe(false);
  });

  test("a viewer is told the composer is not theirs: canSendMessages reads false", async () => {
    fakeDeniedActions = new Set(["operate"]);
    expect(await canSendMessages()).toBe(false);
  });

  test("an operator may send, and canSendMessages reads true", async () => {
    withResources({
      sendText: async () => ({ ok: true, messageId: "wamid.SENT" }),
    });
    expect(await canSendMessages()).toBe(true);
    expect(await sendText({ data: TEXT })).toMatchObject({ ok: true, data: { ok: true, messageId: "wamid.SENT" } });
  });
});

/**
 * One control-plane trip + one data trip per scoped read (perf/cp-context).
 * These bindings implement ONLY the new surface, so a regression to the old
 * link -> resources -> account-scoped read choreography throws.
 */
describe("one gateway call per scoped read", () => {
  function contextBinding(overrides: Record<string, (...args: unknown[]) => unknown> = {}) {
    const calls: string[] = [];
    const args: Record<string, unknown[]> = {};
    const scope = { accountId: "account-a", wabaId: "waba-a", resources: resourcesFor("account-a") };
    const record = (name: string, value: unknown) => async (...a: unknown[]) => {
      calls.push(name);
      args[name] = a;
      return typeof value === "function" ? (value as (...x: unknown[]) => unknown)(...a) : value;
    };
    fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
    gatewayBinding = {
      readConversations: record("readConversations", { scope, data: { items: [], nextCursor: null } }),
      readSubscriberConfig: record("readSubscriberConfig", { scope, data: { url: null } }),
      readDashboardState: record("readDashboardState", { accountId: "account-a", resources: scope.resources, status: null }),
      ...Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, record(k, v)])),
    };
    return { calls, args };
  }

  test("a data read is exactly one gateway call carrying the validated organization", async () => {
    const { calls, args } = contextBinding();
    const res = await listConversations({ data: { wabaId: "waba-a", limit: 5 } });
    expect(res).toEqual({ ok: true, data: { items: [], nextCursor: null } });
    expect(calls).toEqual(["readConversations"]);
    expect(args.readConversations).toEqual([
      { organizationId: ORG_ID, wabaId: "waba-a", rejectUnknown: undefined, mode: undefined },
      { limit: 5 },
    ]);
  });

  test("requested WABA, rejectUnknown and mode reach the gateway, which owns the selection", async () => {
    const { args } = contextBinding();
    await getSubscriberConfig({ data: { wabaId: "waba-foreign" } });
    expect(args.readSubscriberConfig).toEqual([
      { organizationId: ORG_ID, wabaId: "waba-foreign", rejectUnknown: undefined, mode: "any" },
    ]);
  });

  test("the root loader needs one call and no separate context resolution", async () => {
    const { calls } = contextBinding();
    const res = await getDashboardState();
    expect(res).toMatchObject({ ok: true, data: { stage: "account-ready" } });
    expect(calls).toEqual(["readDashboardState"]);
  });

  test("with billing on, the state says whether this member's role may manage it", async () => {
    const env = workerEnv as { CREEM_API_KEY?: string };
    env.CREEM_API_KEY = "creem_test";
    try {
      contextBinding();
      expect(await getDashboardState()).toMatchObject({
        ok: true,
        data: { billing: { subscribed: false, canManage: true } },
      });
      // An operator or viewer: can read the workspace, cannot administer it.
      fakeDeniedActions = new Set(["administer"]);
      expect(await getDashboardState()).toMatchObject({
        ok: true,
        data: { stage: "account-ready", billing: { subscribed: false, canManage: false } },
      });
    } finally {
      delete env.CREEM_API_KEY;
    }
  });

  test("a gateway refusal keeps its message and is not cached", async () => {
    let attempt = 0;
    const { calls } = contextBinding({
      readConversations: () => {
        if (++attempt === 1) throw new Error('WABA "waba-p" is still provisioning');
        return { scope: {}, data: { items: [], nextCursor: null } };
      },
    });
    expect(await listConversations()).toEqual(unreachable('WABA "waba-p" is still provisioning'));
    expect((await listConversations()).ok).toBe(true);
    expect(calls).toEqual(["readConversations", "readConversations"]);
  });

  test("the resolved context is memoized per Request for the remaining consumers", async () => {
    const calls: string[] = [];
    fakeSessionHeaders = new Headers({ cookie: "better-auth.session_token=fake" });
    gatewayBinding = {
      resolveOrganizationScope: async () => {
        calls.push("resolveOrganizationScope");
        return { accountId: "account-a", resources: resourcesFor("account-a") };
      },
    };
    pinnedRequest = new Request("http://localhost:3000/", { headers: fakeSessionHeaders });
    await getAccountResources();
    await getAccountResources();
    expect(calls).toEqual(["resolveOrganizationScope"]);
    pinnedRequest = new Request("http://localhost:3000/", { headers: fakeSessionHeaders });
    await getAccountResources();
    expect(calls).toHaveLength(2);
  });
});

describe("selectWaba (shared by the dashboard and the gateway)", () => {
  const w = (wabaId: string, status: "active" | "pending" | "failed" = "active") =>
    wabaFixture("account-a", wabaId, { status }) as unknown as Parameters<typeof selectWaba>[1][number];

  test("default prefers the first active WABA, falling back to the first by id", () => {
    expect(selectWaba("account-a", [w("a", "pending"), w("b")]).wabaId).toBe("b");
    expect(() => selectWaba("account-a", [w("a", "pending")])).toThrow('WABA "a" is still provisioning');
    expect(() => selectWaba("account-a", [])).toThrow('Account "account-a" has no registered WABAs');
  });

  test("a foreign WABA falls back unless rejectUnknown, and mode any admits pending", () => {
    expect(selectWaba("account-a", [w("a")], "foreign").wabaId).toBe("a");
    expect(() => selectWaba("account-a", [w("a")], "foreign", true)).toThrow(
      'WABA "foreign" is not owned by account "account-a"',
    );
    expect(selectWaba("account-a", [w("a", "pending")], "a", false, "any").wabaId).toBe("a");
    expect(() => selectWaba("account-a", [w("a", "failed")], "a")).toThrow('WABA "a" provisioning failed');
  });
});

describe("validateEditTemplateInput", () => {
  const EDIT = {
    wabaId: "waba-a",
    templateId: " 555 ",
    name: " order_update ",
    language: "en_US",
    bodyText: "Hi {{1}}",
    bodyExamples: [" Ada "],
  };

  test("trims the identifiers and keeps the content rules of create", () => {
    expect(validateEditTemplateInput(EDIT)).toEqual({
      wabaId: "waba-a",
      templateId: "555",
      name: "order_update",
      language: "en_US",
      bodyText: "Hi {{1}}",
      bodyExamples: ["Ada"],
    });
    expect(() => validateEditTemplateInput({ ...EDIT, bodyExamples: [] })).toThrow();
  });

  test("category is optional, and never AUTHENTICATION", () => {
    expect(validateEditTemplateInput({ ...EDIT, category: "MARKETING" }).category).toBe("MARKETING");
    expect(() => validateEditTemplateInput({ ...EDIT, category: "AUTHENTICATION" })).toThrow();
  });

  test("the template id is digits only", () => {
    expect(() => validateEditTemplateInput({ ...EDIT, templateId: "../555" })).toThrow("invalid template id");
    expect(() => validateEditTemplateInput({ ...EDIT, templateId: undefined })).toThrow("invalid template id");
  });
});

// The gateway refuses these too (apps/gateway/tests/worker/multi-tenant.spec.ts);
// here the console refuses first, so a WABA the account does not own is never
// named in an RPC at all (eccos-tdrm).
describe("a WABA the account does not own is refused before the gateway", () => {
  const FOREIGN = "waba-foreign";
  const calls: Array<[string, () => Promise<unknown>]> = [
    [
      "sendReaction",
      () =>
        sendReaction({
          data: { wabaId: FOREIGN, phoneNumberId: "phone-a", to: "34600111222", messageId: "wamid.IN1", emoji: "👍" },
        }),
    ],
    [
      "editTemplate",
      () =>
        editTemplate({
          data: { wabaId: FOREIGN, templateId: "555", name: "order_update", language: "en_US", bodyText: "Hi" },
        }),
    ],
    ["deleteTemplate", () => deleteTemplate({ data: { wabaId: FOREIGN, name: "order_update", templateId: "555" } })],
  ];

  for (const [name, call] of calls) {
    test(name, async () => {
      let reached = false;
      const touch = async () => {
        reached = true;
        return { ok: true };
      };
      withResources({ sendReaction: touch, editTemplate: touch, deleteTemplate: touch });
      expect(await call()).toEqual(unreachable('WABA "waba-foreign" is not owned by account "account-a"'));
      expect(reached).toBe(false);
    });
  }
});
