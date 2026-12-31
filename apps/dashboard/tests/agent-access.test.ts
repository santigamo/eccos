/**
 * The person's side of an agent's grant (tasks 1.4 and 1.4a): only the grant's own user, still
 * owner or admin, approves an elevation (with a recent code when they set up two-factor); a request expires;
 * Connected agents lists the grant, ends its elevation, and revokes it.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { BASE_URL, connectAgent } from "./helpers/agent-grant";
import { enrollTotp } from "./helpers/step-up";

const fakeEnv: Record<string, unknown> = {};
let requestHeaders = new Headers();
installServerFnMocks({
  env: fakeEnv,
  getRequest: () =>
    new Request(`${BASE_URL}/agents/approve`, { headers: requestHeaders }),
});

const access = await import("../src/agent-access");
const { openElevationRequest, readGrant } = await import(
  "../src/server/agent-grants"
);

const gateway = {
  ensureOrganizationAccount: async (organizationId: string) => ({
    accountId: `acct-${organizationId}`,
    status: "active",
  }),
  getOrganizationAccountLink: async (organizationId: string) => ({
    accountId: `acct-${organizationId}`,
    status: "active",
  }),
};

afterEach(() => {
  requestHeaders = new Headers();
});

async function pendingRequest(now = Date.now(), args = '{"label":"production"}') {
  const flow = await connectAgent({
    env: fakeEnv,
    setHeaders: (headers) => {
      requestHeaders = headers;
    },
    gateway,
  });
  const d1 = flow.db as unknown as D1Database;
  const { requestId } = await openElevationRequest(
    d1,
    flow.ref,
    "api_key_create",
    args,
    now,
  );
  return { ...flow, d1, requestId };
}

describe("approving an elevation", () => {
  test("a user without two-factor approves without a code", async () => {
    const { d1, ref, requestId } = await pendingRequest();
    const approved = await access.approveAgentRequest({ data: { requestId, once: false } });
    expect(approved.ok).toBe(true);
    expect((await readGrant(d1, ref)).elevatedUntil).toBe(approved.ok ? approved.until : -1);
  });

  test("approving only the call answers the request and elevates nothing", async () => {
    const { d1, ref, requestId } = await pendingRequest();
    const approved = await access.approveAgentRequest({ data: { requestId, once: true } });
    expect(approved.ok && approved.until - Date.now()).toBeLessThanOrEqual(10 * 60_000);
    expect((await readGrant(d1, ref)).elevatedUntil).toBeNull();
    expect(await access.getAgentApproval({ data: { requestId } })).toEqual({ state: "gone" });
  });

  test("shows each argument as JSON, with the characters that hide or reorder text escaped", async () => {
    const { requestId } = await pendingRequest(undefined, JSON.stringify({ label: " a\u202eb\u200b", empty: "", replace: "true" }));
    expect(await access.getAgentApproval({ data: { requestId } })).toMatchObject({
      args: [
        { name: "label", value: '" a\\u{202e}b\\u{200b}"' },
        { name: "empty", value: '""' },
        { name: "replace", value: '"true"' },
      ],
    });
  });

  test("with a second factor, a stale one is refused; proved, the grant is elevated for 24 hours", async () => {
    const { db, d1, ref, requestId } = await pendingRequest();
    expect(await access.getAgentApproval({ data: { requestId } })).toEqual({
      state: "pending",
      clientName: "Agent",
      workspaceName: "Shop",
      tool: "api_key_create",
      args: [{ name: "label", value: '"production"' }],
    });
    enrollTotp(db, "owner@corp.test");
    db.query('UPDATE session SET "stepUpAt" = NULL').run();
    expect(await access.approveAgentRequest({ data: { requestId, once: false } })).toEqual({
      ok: false,
      reason: "reauth-required",
    });
    expect((await readGrant(d1, ref)).elevatedUntil).toBeNull();

    enrollTotp(db, "owner@corp.test");
    const approved = await access.approveAgentRequest({ data: { requestId, once: false } });
    expect(approved.ok && approved.until - Date.now()).toBeGreaterThan(
      23 * 3600_000,
    );
    expect((await readGrant(d1, ref)).elevatedUntil).toBe(
      approved.ok ? approved.until : -1,
    );
    expect(await access.approveAgentRequest({ data: { requestId, once: false } })).toEqual({
      ok: false,
      reason: "gone",
    });
  });

  test("another user's request, an expired one and a demoted approver are refused", async () => {
    const { db, requestId } = await pendingRequest();
    enrollTotp(db, "owner@corp.test");
    db.query("UPDATE member SET role = 'operator'").run();
    expect(await access.approveAgentRequest({ data: { requestId, once: false } })).toEqual({
      ok: false,
      reason: "forbidden",
    });

    db.query(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ('someone-else', 'Else', 'else@corp.test', 1, '2026-01-01', '2026-01-01')`,
    ).run();
    db.query(`UPDATE "agentElevation" SET "userId" = 'someone-else'`).run();
    expect(await access.getAgentApproval({ data: { requestId } })).toEqual({
      state: "gone",
    });

    const { db: db2, requestId: expired } = await pendingRequest(
      Date.now() - 11 * 60_000,
    );
    enrollTotp(db2, "owner@corp.test");
    expect(
      await access.approveAgentRequest({ data: { requestId: expired, once: false } }),
    ).toEqual({ ok: false, reason: "gone" });
  });
});

describe("approving an elevation, refused", () => {
  test("a second factor older than 15 minutes asks for it again", async () => {
    const { db, d1, ref, requestId } = await pendingRequest();
    enrollTotp(db, "owner@corp.test");
    db.query(`UPDATE session SET "stepUpAt" = ?`).run(new Date(Date.now() - 16 * 60_000).toISOString());
    expect(await access.approveAgentRequest({ data: { requestId, once: false } })).toEqual({ ok: false, reason: "reauth-required" });
    expect((await readGrant(d1, ref)).elevatedUntil).toBeNull();
  });

  test("a request whose grant was revoked is gone", async () => {
    const { db, requestId } = await pendingRequest();
    enrollTotp(db, "owner@corp.test");
    db.query(`DELETE FROM "oauthConsent"`).run();
    expect(await access.approveAgentRequest({ data: { requestId, once: false } })).toEqual({ ok: false, reason: "gone" });
  });
});

describe("Connected agents", () => {
  test("lists the grant, ends its elevation, and revoke removes it", async () => {
    const { db, d1, ref, requestId } = await pendingRequest();
    enrollTotp(db, "owner@corp.test");
    await access.approveAgentRequest({ data: { requestId, once: false } });

    const listed = await access.listConnectedAgents();
    expect(listed).toEqual({
      organizationId: ref.organizationId,
      agents: [{ clientId: ref.clientId, name: "Agent", connectedAt: expect.any(Number), elevatedUntil: expect.any(Number) }],
      serverUrl: fakeEnv.MCP_RESOURCE,
    });

    const target = { clientId: ref.clientId, organizationId: ref.organizationId };
    await access.endAgentElevation({ data: target });
    expect((await readGrant(d1, ref)).elevatedUntil).toBeNull();
    await access.revokeConnectedAgent({ data: target });
    expect(await access.listConnectedAgents()).toEqual({ organizationId: ref.organizationId, agents: [], serverUrl: fakeEnv.MCP_RESOURCE });
    expect((await readGrant(d1, ref)).consent).toBeNull();
  });

  test("End and Revoke from a tab showing another workspace are refused, and change nothing", async () => {
    const { db, d1, ref, requestId } = await pendingRequest();
    enrollTotp(db, "owner@corp.test");
    await access.approveAgentRequest({ data: { requestId, once: false } });
    const stale = { clientId: ref.clientId, organizationId: "org-the-tab-showed" };
    await expect(access.endAgentElevation({ data: stale })).rejects.toThrow("session moved");
    await expect(access.revokeConnectedAgent({ data: stale })).rejects.toThrow("session moved");
    const grant = await readGrant(d1, ref);
    expect(grant.consent).not.toBeNull();
    expect(grant.elevatedUntil).not.toBeNull();
  });

  test("an elevation is not shown once its user may no longer elevate", async () => {
    const { db, requestId } = await pendingRequest();
    enrollTotp(db, "owner@corp.test");
    await access.approveAgentRequest({ data: { requestId, once: false } });
    db.query("UPDATE member SET role = 'operator'").run();
    const listed = await access.listConnectedAgents();
    expect(listed.agents[0]?.elevatedUntil).toBeNull();
  });
});
