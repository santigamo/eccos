import { describe, expect, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/**
 * The root guards moved out of the loader into a per-navigation `beforeLoad`
 * that decides from the root's held snapshot (no request) and awaits one read
 * only for a new scope or an invalidated root.
 */
installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const { rootChrome, rootRedirect, Route } = await import("../src/routes/__root");

type State = Parameters<typeof rootRedirect>[1];
const noOrg = { ok: true, data: { stage: "no-organization" } } as State;
const accountReady = {
  ok: true,
  data: { stage: "account-ready", resources: { account: null, wabas: [{ wabaId: "w1" }] } },
} as unknown as State;
const accountReadyNoWaba = {
  ok: true,
  data: { stage: "account-ready", resources: { account: null, wabas: [] } },
} as unknown as State;
const ready = { ok: true, data: { stage: "ready" } } as unknown as State;

describe("rootChrome", () => {
  test("a signed-in user outside the tenant chrome still gets the step-up sheets (approving with no active workspace)", () => {
    const user = { id: "u1" };
    expect(rootChrome({ ...noOrg, user }, "/agents/approve")).toBe("signed-in");
    expect(rootChrome({ ...ready, user }, "/oauth/consent")).toBe("signed-in");
    expect(rootChrome({ ...ready, user }, "/agents/approve")).toBe("tenant");
    expect(rootChrome({ ok: false }, "/signin")).toBe("bare");
    // A session with no workspace chosen yet fails the tenant read but is still signed in.
    const choosing = { ok: false, reason: "select-organization", user };
    expect(rootChrome(choosing, "/agents/approve")).toBe("signed-in");
  });
});

describe("rootRedirect (per stage)", () => {
  test("the connection-link page is never redirected into the console", () => {
    expect(rootRedirect("/connect", noOrg)).toBeUndefined();
    expect(rootRedirect("/connect", accountReadyNoWaba)).toBeUndefined();
  });

  test("the OAuth workspace and consent pages are never redirected, with or without a workspace", () => {
    for (const page of ["/oauth/workspace", "/oauth/consent"]) {
      expect(rootRedirect(page, noOrg)).toBeUndefined();
      expect(rootRedirect(page, accountReadyNoWaba)).toBeUndefined();
      expect(rootRedirect(page, ready)).toBeUndefined();
    }
  });


  test("no-organization is sent to /onboarding from anywhere else, and stays there", () => {
    expect(rootRedirect("/events", noOrg)).toBe("/onboarding");
    expect(rootRedirect("/", noOrg)).toBe("/onboarding");
    expect(rootRedirect("/onboarding", noOrg)).toBeUndefined();
  });

  test("an invitee reaches /invitations before any workspace or number exists (eccos-ayd9)", () => {
    expect(rootRedirect("/invitations", noOrg)).toBeUndefined();
    expect(rootRedirect("/invitations", accountReadyNoWaba)).toBeUndefined();
    expect(rootRedirect("/invitations", accountReady)).toBeUndefined();
    expect(rootRedirect("/invitations", ready)).toBeUndefined();
  });

  test("account-ready leaves /onboarding and is bounced from pages that need a number", () => {
    expect(rootRedirect("/onboarding", accountReady)).toBe("/");
    expect(rootRedirect("/events", accountReady)).toBe("/numbers");
    expect(rootRedirect("/templates", accountReady)).toBeUndefined();
    expect(rootRedirect("/templates", accountReadyNoWaba)).toBe("/numbers");
    expect(rootRedirect("/numbers", accountReadyNoWaba)).toBeUndefined();
  });

  test("ready reaches every page, but not /onboarding", () => {
    expect(rootRedirect("/events", ready)).toBeUndefined();
    expect(rootRedirect("/onboarding", ready)).toBe("/");
  });

  test("a failed read never redirects", () => {
    expect(rootRedirect("/events", { ok: false } as unknown as State)).toBeUndefined();
  });
});

describe("root beforeLoad", () => {
  const options = Route.options as unknown as { beforeLoad: (ctx: unknown) => unknown };
  const rootMatch = (over: object) => ({ routeId: "__root__", status: "success", invalid: false, ...over });
  const run = (pathname: string, match: object, read: () => Promise<State>, search: object = {}) =>
    options.beforeLoad({
      context: { bootstrap: { read } },
      location: { pathname, search },
      matches: [match],
      search: {},
    });
  const never = () => {
    throw new Error("must not read");
  };
  const redirectTarget = (error: unknown) => (error as { options?: { to?: string } })?.options?.to;

  test("a held, valid snapshot decides synchronously with no read", () => {
    expect(() => run("/events", rootMatch({ loaderData: ready }), never)).not.toThrow();
    let thrown: unknown;
    try {
      run("/events", rootMatch({ loaderData: noOrg }), never);
    } catch (error) {
      thrown = error;
    }
    expect(redirectTarget(thrown)).toBe("/onboarding");
  });

  test("a verified sign-up's marker survives the redirect", () => {
    let thrown: unknown;
    try {
      run("/", rootMatch({ loaderData: noOrg }), never, { verified: 1 });
    } catch (error) {
      thrown = error;
    }
    expect((thrown as { options?: { href?: string } }).options?.href).toBe("/onboarding?verified=1");
  });

  test("a new scope or an invalidated root awaits exactly one read", async () => {
    for (const match of [rootMatch({ status: "pending" }), rootMatch({ loaderData: ready, invalid: true })]) {
      let reads = 0;
      const result = run("/events", match, async () => {
        reads++;
        return noOrg;
      }) as Promise<void>;
      await result.then(
        () => {
          throw new Error("expected a redirect");
        },
        (error) => expect(redirectTarget(error)).toBe("/onboarding"),
      );
      expect(reads).toBe(1);
    }
  });

  test("the root is reused for 30s and never given shouldReload", () => {
    expect(Route.options.staleTime).toBe(30_000);
    expect(Route.options.preloadStaleTime).toBe(30_000);
    expect((Route.options as { shouldReload?: unknown }).shouldReload).toBeUndefined();
  });
});
