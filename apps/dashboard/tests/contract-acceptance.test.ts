/**
 * Accepting the contract, against a real Better Auth on bun:sqlite: the server decides the version,
 * the user, the workspace and the role, one row per workspace and version, and nothing while it is off.
 */

import { beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { getMigrations } from "better-auth/db/migration";
import { withD1Statements } from "./helpers/d1-statements";
import { applyContractAcceptance } from "./helpers/migrations";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

const BASE_URL = "http://localhost:3000";
const DAY_MS = 86_400_000;
const utcDay = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

const CONTRACT = {
  CONTRACT_VERSION: "2026-12",
  CONTRACT_URL_EN: "https://example.com/contract",
  CONTRACT_URL_ES: "https://example.com/es/contrato",
  CONTRACT_APPLIES_FROM: utcDay(30),
};

// Mutated in place: the modules under test bind `env` at import time.
const fakeEnv: Record<string, unknown> = {};
let currentRequest = new Request(`${BASE_URL}/`);

installServerFnMocks({ env: fakeEnv, getRequest: () => currentRequest });

const { acceptContract, acceptContractInput, getContract } = await import("../src/server/contract");
const { createOrganization, createOrgInput } = await import("../src/organizations");
const { contractTerms, contractUrl } = await import("../src/lib/contract");
const { createAuth } = await import("../src/auth/auth");
const { CaptureMailSender } = await import("../src/auth/mail");
const { authConfigFromEnv } = await import("../src/auth/config");

type Auth = ReturnType<typeof createAuth>;
let auth: Auth;
let db: Database;

beforeEach(async () => {
  for (const key of Object.keys(fakeEnv)) delete fakeEnv[key];
  db = withD1Statements(new Database(":memory:"));
  Object.assign(fakeEnv, CONTRACT, {
    BETTER_AUTH_URL: BASE_URL,
    DB: db,
    GATEWAY: { ensureOrganizationAccount: async () => ({ accountId: "acc_1", status: "active" }) },
  });
  auth = createAuth({ ...authConfigFromEnv(fakeEnv as never), mail: new CaptureMailSender() });
  await (await getMigrations(auth.options)).runMigrations();
  applyContractAcceptance(db);
  currentRequest = new Request(`${BASE_URL}/`);
});

async function signIn(email: string): Promise<{ userId: string; cookie: string }> {
  const post = (path: string, body: object) =>
    auth.handler(
      new Request(`${BASE_URL}/api/auth/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE_URL },
        body: JSON.stringify(body),
      }),
    );
  await post("sign-up/email", { email, password: "correct-horse-battery", name: email });
  db.query('UPDATE user SET "emailVerified" = 1 WHERE email = ?').run(email);
  const res = await post("sign-in/email", { email, password: "correct-horse-battery" });
  expect(res.status).toBe(200);
  const { id } = db.query("SELECT id FROM user WHERE email = ?").get(email) as { id: string };
  return { userId: id, cookie: res.headers.get("set-cookie")!.split(";")[0]! };
}

/** Each call is a new request, as in the Worker: what one read is never reused by the next. */
function actAs({ cookie }: { cookie: string }, locale = "en") {
  currentRequest = new Request(`${BASE_URL}/`, { headers: { cookie: `${cookie}; eccos-locale=${locale}` } });
}

/** An owner and their workspace, made before anyone could accept (straight through Better Auth). */
async function ownerWithWorkspace(email = "owner@corp.test") {
  const owner = await signIn(email);
  const org = (await auth.api.createOrganization({
    body: { name: "Shop", slug: crypto.randomUUID() },
    headers: new Headers({ cookie: owner.cookie }),
  })) as { id: string };
  return { owner, organizationId: org.id };
}

async function member(organizationId: string, role: string) {
  const user = await signIn(`${crypto.randomUUID()}@corp.test`);
  await auth.api.addMember({ body: { userId: user.userId, role: role as "admin", organizationId } });
  return user;
}

type Row = { organizationId: string; version: string; userId: string; locale: string; acceptedAt: number };
const rows = () => db.query('SELECT * FROM "contractAcceptance" ORDER BY "acceptedAt", "version"').all() as Row[];
const accept = (organizationId: string, version = CONTRACT.CONTRACT_VERSION) => acceptContract({ data: { organizationId, version } });

describe("the configuration", () => {
  test("reads the version, its links and 00:00 UTC of its day", () => {
    const terms = contractTerms({ ...CONTRACT, CONTRACT_APPLIES_FROM: "2027-02-01" })!;
    expect(terms).toEqual({
      version: "2026-12",
      urls: { en: CONTRACT.CONTRACT_URL_EN, es: CONTRACT.CONTRACT_URL_ES },
      appliesFrom: Date.UTC(2027, 1, 1),
    });
    expect((["en", "es", "it", "pt"] as const).map((locale) => contractUrl(terms, locale))).toEqual([
      CONTRACT.CONTRACT_URL_EN,
      CONTRACT.CONTRACT_URL_ES,
      CONTRACT.CONTRACT_URL_EN,
      CONTRACT.CONTRACT_URL_EN,
    ]);
  });

  test.each([
    ["no version", { CONTRACT_VERSION: undefined }],
    ["an empty version", { CONTRACT_VERSION: "" }],
    ["a version that is not text", { CONTRACT_VERSION: 2 }],
    ["a version longer than the browser may send back", { CONTRACT_VERSION: "v".repeat(129) }],
    ["no English link", { CONTRACT_URL_EN: undefined }],
    ["a Spanish link that is not https", { CONTRACT_URL_ES: "http://example.com/es" }],
    ["no date", { CONTRACT_APPLIES_FROM: undefined }],
    ["a date in another shape", { CONTRACT_APPLIES_FROM: "01/02/2027" }],
    ["a day that does not exist", { CONTRACT_APPLIES_FROM: "2027-02-30" }],
  ])("is off with %s", (_, change) => {
    expect(contractTerms({ ...CONTRACT, ...change })).toBeNull();
  });
});

describe("while it is off", () => {
  test("nothing is shown and nothing is recorded, not even with a version from the browser", async () => {
    fakeEnv.CONTRACT_VERSION = "";
    const { owner, organizationId } = await ownerWithWorkspace();
    actAs(owner);
    expect(await getContract()).toBeNull();
    expect(await accept(organizationId)).toEqual({ ok: true, data: { recorded: false } });
    expect((await createOrganization({ data: { name: "Second", contractVersion: "2026-12" } })).ok).toBe(true);
    expect(rows()).toEqual([]);
  });
});

describe("creating a workspace", () => {
  test("records who accepted which version, in which language, and asks nothing afterwards", async () => {
    const creator = await signIn("new@corp.test");
    actAs(creator, "es");
    const before = Date.now();
    const created = await createOrganization({ data: { name: "New", contractVersion: "2026-12" } });
    if (!created.ok) throw new Error(created.code);
    expect(rows()).toEqual([
      {
        organizationId: created.data.organizationId,
        version: "2026-12",
        userId: creator.userId,
        locale: "es",
        acceptedAt: expect.any(Number),
      },
    ]);
    expect(rows()[0]!.acceptedAt).toBeGreaterThanOrEqual(before);
    actAs(creator);
    expect((await getContract())?.pending).toBeNull();
  });

  test.each([
    ["showed no contract", undefined],
    ["showed an older one", "2025-01"],
  ])("a form that %s records nothing, and its owner is asked", async (_, contractVersion) => {
    const creator = await signIn("stale@corp.test");
    actAs(creator);
    expect((await createOrganization({ data: { name: "Stale", contractVersion } })).ok).toBe(true);
    expect(rows()).toEqual([]);
    actAs(creator);
    expect((await getContract())?.pending?.workspace.name).toBe("Stale");
  });

  test("a failed write still creates the workspace, and its owner is asked on the next visit", async () => {
    const creator = await signIn("unlucky@corp.test");
    db.exec('DROP TABLE "contractAcceptance"');
    actAs(creator);
    expect((await createOrganization({ data: { name: "Unlucky", contractVersion: "2026-12" } })).ok).toBe(true);
    applyContractAcceptance(db);
    actAs(creator);
    expect((await getContract())?.pending?.workspace.name).toBe("Unlucky");
  });

  test("the input takes the version it showed and nothing else about the acceptance", () => {
    expect(createOrgInput.safeParse({ name: "Shop", contractVersion: "2026-12" }).success).toBe(true);
    expect(createOrgInput.safeParse({ name: "Shop", contractVersion: "2026-12", userId: "u" }).success).toBe(false);
  });
});

describe("an existing workspace", () => {
  test("its owner is asked, and accepting is recorded once: the first acceptance stays", async () => {
    const { owner, organizationId } = await ownerWithWorkspace();
    actAs(owner);
    expect((await getContract())?.pending).toEqual({ workspace: { id: organizationId, name: "Shop" }, inForce: false });
    expect(await accept(organizationId)).toEqual({ ok: true, data: { recorded: true } });
    const first = rows();
    expect(first).toMatchObject([{ organizationId, version: "2026-12", userId: owner.userId, locale: "en" }]);

    const second = await member(organizationId, "admin,owner");
    actAs(second, "it");
    expect((await getContract())?.pending).toBeNull();
    expect(await accept(organizationId)).toEqual({ ok: true, data: { recorded: true } });
    expect(rows()).toEqual(first);
  });

  test("an owner whose role is one of several is an owner", async () => {
    const { organizationId } = await ownerWithWorkspace();
    const both = await member(organizationId, "admin,owner");
    actAs(both);
    expect((await getContract())?.pending?.workspace.id).toBe(organizationId);
    await accept(organizationId);
    expect(rows()).toMatchObject([{ userId: both.userId }]);
  });

  test.each([
    ["the day before it applies", 1, false],
    ["the day it applies", 0, true],
    ["later", -30, true],
  ])("%s, in force is %p", async (_, offset, inForce) => {
    fakeEnv.CONTRACT_APPLIES_FROM = utcDay(offset);
    const { owner } = await ownerWithWorkspace();
    actAs(owner);
    expect((await getContract())?.pending?.inForce).toBe(inForce);
  });

  test("an acceptance of an older version asks again, and both stay on record", async () => {
    const { owner, organizationId } = await ownerWithWorkspace();
    actAs(owner);
    await accept(organizationId);
    fakeEnv.CONTRACT_VERSION = "2027-06";
    actAs(owner);
    expect((await getContract())?.pending?.workspace.id).toBe(organizationId);
    // The page still shows the old one: nothing is recorded for a text it never showed.
    expect(await accept(organizationId, "2026-12")).toEqual({ ok: true, data: { recorded: false } });
    expect(rows()).toHaveLength(1);
    await accept(organizationId, "2027-06");
    expect(rows().map((row) => row.version)).toEqual(["2026-12", "2027-06"]);
  });

  test("a page left on another workspace accepts for neither", async () => {
    const { owner, organizationId } = await ownerWithWorkspace();
    await auth.api.createOrganization({
      body: { name: "Other", slug: crypto.randomUUID() },
      headers: new Headers({ cookie: owner.cookie }),
    });
    actAs(owner);
    expect(await accept(organizationId)).toMatchObject({ ok: false, kind: "forbidden", reason: "workspace-changed" });
    expect(rows()).toEqual([]);
  });
});

describe("only an owner accepts", () => {
  test.each(["admin", "operator", "viewer"])("%s is never asked, and is refused without a row", async (role) => {
    fakeEnv.CONTRACT_APPLIES_FROM = utcDay(-1);
    const { organizationId } = await ownerWithWorkspace();
    actAs(await member(organizationId, role));
    expect((await getContract())?.pending).toBeNull();
    expect(await accept(organizationId)).toMatchObject({ ok: false, kind: "forbidden", reason: "missing-permission" });
    expect(rows()).toEqual([]);
  });

  test("someone outside the workspace is refused without a row, even owning another one", async () => {
    const { organizationId } = await ownerWithWorkspace();
    actAs(await signIn("nobody@corp.test"));
    expect(await accept(organizationId)).toMatchObject({ ok: false, kind: "forbidden", reason: "no-organization" });
    const { owner: stranger } = await ownerWithWorkspace("stranger@corp.test");
    actAs(stranger);
    expect(await accept(organizationId)).toMatchObject({ ok: false, kind: "forbidden", reason: "workspace-changed" });
    currentRequest = new Request(`${BASE_URL}/`);
    expect(await accept(organizationId)).toMatchObject({ ok: false, kind: "unauthenticated" });
    expect(rows()).toEqual([]);
  });

  test("the input refuses a user, a role or a time from the browser", () => {
    const input = { organizationId: "o1", version: "2026-12" };
    expect(acceptContractInput.safeParse(input).success).toBe(true);
    for (const extra of [{ userId: "u1" }, { role: "owner" }, { acceptedAt: 1 }]) {
      expect(acceptContractInput.safeParse({ ...input, ...extra }).success).toBe(false);
    }
  });
});

describe("a failed read never blocks the console", () => {
  test("without the table nobody is asked, and workspace creation still shows the contract", async () => {
    fakeEnv.CONTRACT_APPLIES_FROM = utcDay(-1);
    const { owner } = await ownerWithWorkspace();
    db.exec('DROP TABLE "contractAcceptance"');
    actAs(owner);
    expect(await getContract()).toMatchObject({ version: "2026-12", pending: null });
  });
});
