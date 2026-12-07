/**
 * "Continue with Google": the account it creates or joins, the second factor
 * it cannot skip, and the enrollment a passwordless account gets. Google's
 * token endpoint is stubbed; everything else is the Worker's own auth instance.
 */

import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Database } from "bun:sqlite";
import { getMigrations } from "better-auth/db/migration";
import { createAuth } from "../src/auth/auth";
import { CaptureMailSender } from "../src/auth/mail";
import { authConfigFromEnv } from "../src/auth/config";
import { challengeURL } from "../src/auth/social-two-factor";

const BASE_URL = "http://localhost:3000";
const EMAIL = "owner@corp.test";
const PASSWORD = "correct-horse-battery";

async function testAuth(google = true) {
  const db = new Database(":memory:");
  const mail = new CaptureMailSender();
  const auth = createAuth({
    database: db,
    secret: "test-secret-32-chars-minimum-length!!",
    baseURL: BASE_URL,
    trustedOrigins: [BASE_URL],
    mcpResource: "http://localhost:8788/mcp",
    mail,
    requestLocale: "es",
    ...(google ? { google: { clientId: "client-id", clientSecret: "client-secret" } } : {}),
  });
  await (await getMigrations(auth.options)).runMigrations();
  const post = (path: string, body: unknown, cookie?: string) =>
    auth.handler(
      new Request(`${BASE_URL}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE_URL, ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body),
      }),
    );
  return { auth, db, mail, post };
}

function cookiesOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0]!)
    .filter((c) => !c.endsWith("="))
    .join("; ");
}

function idToken(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256", kid: "k" })}.${part({ sub: "google-sub-1", name: "Owner", ...claims })}.sig`;
}

let fetchSpy: ReturnType<typeof spyOn> | undefined;
afterEach(() => fetchSpy?.mockRestore());

/** The browser's round trip through Google: start, Google answers with a code, the callback. */
async function googleSignIn(
  ctx: Awaited<ReturnType<typeof testAuth>>,
  claims: Record<string, unknown>,
  callbackURL = "/?verified=1",
): Promise<Response> {
  fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async () =>
    Response.json({ access_token: "at", id_token: idToken(claims), expires_in: 3600, token_type: "Bearer" })) as never);
  const start = await ctx.post("/sign-in/social", { provider: "google", callbackURL, errorCallbackURL: "/signin" });
  const { url } = (await start.json()) as { url: string };
  const state = new URL(url).searchParams.get("state")!;
  return ctx.auth.handler(
    new Request(`${BASE_URL}/api/auth/callback/google?code=c&state=${state}`, {
      headers: { cookie: cookiesOf(start) },
    }),
  );
}

async function passwordUser(ctx: Awaited<ReturnType<typeof testAuth>>, verified: boolean) {
  await ctx.post("/sign-up/email", { email: EMAIL, password: PASSWORD, name: "Owner" });
  if (verified) ctx.db.query('UPDATE user SET "emailVerified" = 1').run();
}

const providers = (db: Database) =>
  (db.query("SELECT providerId FROM account ORDER BY providerId").all() as { providerId: string }[]).map(
    (row) => row.providerId,
  );

describe("Continue with Google", () => {
  test("off without both secrets: no provider to start", async () => {
    const ctx = await testAuth(false);
    const start = await ctx.post("/sign-in/social", { provider: "google", callbackURL: "/" });
    expect(start.ok).toBe(false);
    expect(authConfigFromEnv({ DB: null, GOOGLE_CLIENT_ID: "id" }).google).toBeUndefined();
    expect(authConfigFromEnv({ DB: null, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" }).google).toEqual({
      clientId: "id",
      clientSecret: "s",
    });
  });

  test("a new address gets a verified account, a session and the request's language", async () => {
    const ctx = await testAuth();
    const callback = await googleSignIn(ctx, { email: EMAIL, email_verified: true });
    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe("/?verified=1");
    expect(cookiesOf(callback)).toContain("session_token");
    expect(ctx.db.query("SELECT emailVerified, locale FROM user").get()).toEqual({ emailVerified: 1, locale: "es" });
    expect(providers(ctx.db)).toEqual(["google"]);
    expect(ctx.mail.sent).toEqual([]);
  });

  test("a verified password account is joined, not duplicated, and keeps its password", async () => {
    const ctx = await testAuth();
    await passwordUser(ctx, true);
    const callback = await googleSignIn(ctx, { email: EMAIL, email_verified: true });
    expect(cookiesOf(callback)).toContain("session_token");
    expect(ctx.db.query("SELECT count(*) AS n FROM user").get()).toEqual({ n: 1 });
    expect(providers(ctx.db)).toEqual(["credential", "google"]);
  });

  test("an unverified sign-up is joined and verified, and its unproven password goes", async () => {
    const ctx = await testAuth();
    await passwordUser(ctx, false);
    const callback = await googleSignIn(ctx, { email: EMAIL, email_verified: true });
    expect(cookiesOf(callback)).toContain("session_token");
    expect(ctx.db.query("SELECT emailVerified FROM user").get()).toEqual({ emailVerified: 1 });
    expect(providers(ctx.db)).toEqual(["google"]);
    expect((await ctx.post("/sign-in/email", { email: EMAIL, password: PASSWORD })).ok).toBe(false);
  });

  test("an address Google has not verified never joins an existing account", async () => {
    const ctx = await testAuth();
    await passwordUser(ctx, true);
    const callback = await googleSignIn(ctx, { email: EMAIL, email_verified: false });
    expect(callback.headers.get("location")).toContain("error=account_not_linked");
    expect(cookiesOf(callback)).not.toContain("session_token");
    expect(providers(ctx.db)).toEqual(["credential"]);
  });

  test("an address Google has not verified gets no session for a new account either", async () => {
    const ctx = await testAuth();
    const callback = await googleSignIn(ctx, { email: EMAIL, email_verified: false });
    expect(callback.headers.get("location")).toStartWith("/signin?error=EMAIL_NOT_VERIFIED");
    expect(cookiesOf(callback)).not.toContain("session_token");
    expect(ctx.mail.sent.map((m) => m.template)).toEqual(["verify-email"]);
  });

  test("an account with TOTP stops at the code step, with no session", async () => {
    const ctx = await testAuth();
    await passwordUser(ctx, true);
    ctx.db.query('UPDATE user SET "twoFactorEnabled" = 1').run();
    const callback = await googleSignIn(ctx, { email: EMAIL, email_verified: true }, "/members?verified=1");
    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe("/signin?two_factor=1&redirect=%2Fmembers");
    expect(cookiesOf(callback)).not.toContain("session_token");
    expect(cookiesOf(callback)).toContain("two_factor=");
    expect(ctx.db.query("SELECT count(*) AS n FROM session").get()).toEqual({ n: 0 });
    // The plugin's own challenge: its cookie names the account (which has no secret in this test).
    const code = async (cookie?: string) =>
      ((await (await ctx.post("/two-factor/verify-totp", { code: "000000" }, cookie)).json()) as { code?: string }).code;
    expect(await code()).toBe("INVALID_TWO_FACTOR_COOKIE");
    expect(await code(cookiesOf(callback))).toBe("TOTP_NOT_ENABLED");
  });

  test("an agent authorization survives the code step", () => {
    expect(challengeURL("/api/auth/oauth2/authorize?client_id=c&sig=s&ba_param=client_id", BASE_URL)).toBe(
      "/signin?two_factor=1&client_id=c&sig=s&ba_param=client_id",
    );
    expect(challengeURL("https://evil.test/x", BASE_URL)).toBe("/signin?two_factor=1");
  });

  test("an ID token cannot sign in around the redirect", async () => {
    const ctx = await testAuth();
    const response = await ctx.post("/sign-in/social", { provider: "google", idToken: { token: "t" } });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code?: string }).code).toBe("ID_TOKEN_SIGN_IN_DISABLED");
  });

  test("a Google-only account sets up TOTP with the mailed code alone; a password account still needs its password", async () => {
    const ctx = await testAuth();
    const cookie = cookiesOf(await googleSignIn(ctx, { email: EMAIL, email_verified: true }));
    expect((await ctx.post("/two-factor/send-enable-code", {}, cookie)).status).toBe(200);
    const code = ctx.mail.sent.at(-1)!.variables.code!;
    const enable = await ctx.post("/two-factor/enable", { emailCode: code }, cookie);
    expect(((await enable.json()) as { totpURI?: string }).totpURI).toStartWith("otpauth://");

    const other = await testAuth();
    await passwordUser(other, true);
    const signedIn = cookiesOf(await other.post("/sign-in/email", { email: EMAIL, password: PASSWORD }));
    expect((await other.post("/two-factor/send-enable-code", {}, signedIn)).status).toBe(400);
  });
});
