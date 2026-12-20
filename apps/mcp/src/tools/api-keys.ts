import { z } from "zod";
import { claimFields, claimReady, tooManyPending } from "./claim";
import { offer } from "./next";
import { ToolError, defineTool } from "./registry";
import { isoTime } from "./time";

/** The console's key label rule (validateIssueKeyInput). */
const MAX_LABEL_LENGTH = 200;
/** The control plane's key ids: `key_` and a UUID's hex. Never a key itself, so it is safe in an audit line. */
const KEY_ID_PATTERN = /^key_[A-Za-z0-9]{1,64}$/;

export const apiKeysList = defineTool({
  name: "api_keys_list",
  action: "administer",
  reads: [],
  stepUp: false,
  title: "List API keys and pending claims",
  description: [
    "Lists this workspace's /v1 API keys (never their values) and its pending claims: keys made by api_key_create that nobody has",
    "claimed yet, with when each expires. A key made by claim appears once it is claimed.",
  ].join(" "),
  inputSchema: z.object({}),
  outputSchema: z.object({
    keys: z.array(
      z.object({
        keyId: z.string(),
        label: z.string().nullable(),
        createdAt: z.string(),
        revokedAt: z.string().nullable(),
      }),
    ),
    pendingClaims: z.array(
      z.object({
        kind: z.enum(["api_key", "subscriber_secret"]).describe("subscriber_secret: a webhook signing secret, which no tool makes."),
        label: z.string().nullable(),
        wabaId: z.string().nullable(),
        createdAt: z.string(),
        expiresAt: z.string(),
        createdByYou: z.boolean().describe("Whether the person this agent acts for made it."),
      }),
    ),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  run: async (_input, actor, deps) => {
    const { gateway } = deps.for("administer");
    const [keys, claims] = await Promise.all([
      gateway.listApiKeys(actor.accountId),
      gateway.listSecretClaims(actor.accountId),
    ]);
    const active = keys.filter((key) => key.revokedAt === null).length;
    const keyClaimPending = claims.some((claim) => claim.kind === "api_key");
    const counts = `${active} active ${active === 1 ? "key" : "keys"}, ${keys.length - active} revoked, ${claims.length} pending ${claims.length === 1 ? "claim" : "claims"}.`;
    const fact =
      active === 0 && keyClaimPending
        ? `${counts} An API key claim is waiting to be redeemed: whoever holds its command or link redeems it before it expires, and the key appears here then.`
        : counts;
    return {
      keys: keys.map((key) => ({
        keyId: key.keyId,
        label: key.label,
        createdAt: isoTime(key.createdAt, actor.timeZone) as string,
        revokedAt: isoTime(key.revokedAt, actor.timeZone),
      })),
      pendingClaims: claims.map((claim) => ({
        kind: claim.kind,
        label: claim.kind === "api_key" ? claim.label : null,
        wabaId: claim.kind === "subscriber_secret" ? claim.wabaId : null,
        createdAt: isoTime(claim.createdAt, actor.timeZone) as string,
        expiresAt: isoTime(claim.expiresAt, actor.timeZone) as string,
        createdByYou: claim.creatorUserId === actor.userId,
      })),
      ...offer(
        deps,
        actor,
        fact,
        ...(active === 0 && !keyClaimPending ? [{ tool: "api_key_create" as const, call: "Call api_key_create to make one for the /v1 API." }] : []),
      ),
    };
  },
});

export const apiKeyCreate = defineTool({
  name: "api_key_create",
  action: "administer",
  reads: [],
  stepUp: true,
  sensitive: true,
  title: "Create an API key",
  description: [
    "Makes a /v1 API key, delivered by a one-time claim so it never passes through you: run the returned command (it writes ECCOS_API_KEY",
    "to .env) or give the link to a person, within 10 minutes. No key exists until it is claimed. Use delivery inline only when you can do",
    "neither: the key then enters your context.",
  ].join(" "),
  inputSchema: z.object({
    label: z.string().trim().max(MAX_LABEL_LENGTH).optional().describe('e.g. "production server".'),
    delivery: z.enum(["claim", "inline"]).default("claim"),
  }),
  outputSchema: z.object({
    status: z.enum(["claim_ready", "issued"]),
    claimUrl: claimFields.claimUrl.optional(),
    command: claimFields.command.optional(),
    expiresAt: claimFields.expiresAt.optional(),
    keyId: z.string().optional(),
    apiKey: z.string().optional().describe("Only with delivery inline: the key, shown this once."),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  audit: (input) => ({ delivery: input.delivery }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("administer");
    const label = input.label || undefined;
    if (input.delivery === "inline") {
      const issued = await gateway.issueApiKey(actor.accountId, label);
      trail.note({ keyId: issued.keyId });
      return {
        status: "issued" as const,
        keyId: issued.keyId,
        apiKey: issued.apiKey,
        detail:
          "This is the only time the key is shown. Store it where the /v1 client reads it (for example ECCOS_API_KEY in .env), send it as Authorization: Bearer <key>, and do not repeat it in the conversation.",
        nextTool: null,
      };
    }
    const claim = await gateway.createSecretClaim(
      actor.accountId,
      { kind: "api_key", ...(label ? { label } : {}) },
      { userId: actor.userId, clientId: actor.clientId },
    );
    if (claim === "too_many_pending")
      throw tooManyPending(deps, actor, "No key and no claim was made.");
    trail.note({ claimId: claim.claimId });
    return claimReady(deps.consoleOrigin, claim, actor.timeZone);
  },
});

export const apiKeyRevoke = defineTool({
  name: "api_key_revoke",
  action: "administer",
  reads: [],
  stepUp: true,
  sensitive: true,
  title: "Revoke an API key",
  description: [
    "Revokes one API key at once and for good: every /v1 call with it is refused. Use it when a key leaked, or when a claim you made was",
    "already claimed by someone else.",
  ].join(" "),
  inputSchema: z.object({
    keyId: z
      .string()
      .trim()
      .regex(KEY_ID_PATTERN, "a key id from api_keys_list, like key_…")
      .describe("The key's id from api_keys_list (key_…), never the key itself."),
  }),
  outputSchema: z.object({
    status: z.literal("revoked"),
    keyId: z.string(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  audit: (input) => ({ keyId: input.keyId }),
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("administer");
    if (!(await gateway.revokeApiKey(actor.accountId, input.keyId))) {
      throw new ToolError(
        offer(
          deps,
          actor,
          `This workspace has no active key ${input.keyId}: it may be revoked already.`,
          {
            tool: "api_keys_list",
            call: "Call api_keys_list to see its keys.",
          },
        ).detail,
        "not_found",
      );
    }
    return {
      status: "revoked" as const,
      keyId: input.keyId,
      detail: `Key ${input.keyId} is revoked: the /v1 API refuses it from now on.`,
      nextTool: null,
    };
  },
});
