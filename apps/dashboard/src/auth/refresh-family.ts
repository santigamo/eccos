/**
 * Refresh-token reuse ends the reused grant only, in its own workspace (eccos-e0h.6).
 *
 * When a rotated or revoked refresh token comes back past the reuse window, Better Auth
 * (`invalidateRefreshFamily`, @better-auth/oauth-provider 1.7.27) deletes every refresh token
 * of that client and user, and the access tokens linked to them, whatever their `referenceId`.
 * A grant is bound to one workspace, and the same person can connect the same client to
 * several, so a reuse in one would log the client out of all of them.
 *
 * On the two endpoints that detect reuse, this request's adapter remembers the workspace of the
 * refresh token presented, and adds it to any token delete keyed on client and user, the shape
 * only that invalidation uses. The reused workspace's tokens all go; the others stay.
 * `ctx.context` is this request's copy, so nothing outlives the request.
 */

import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";

const REUSE_DETECTING_PATHS = new Set(["/oauth2/token", "/oauth2/revoke"]);
const TOKEN_MODELS = new Set(["oauthRefreshToken", "oauthAccessToken"]);

type Where = { field: string }[] | undefined;
const keys = (where: Where, field: string) => where?.some((clause) => clause.field === field) ?? false;

export const refreshFamilyPerWorkspace = {
  id: "eccos-refresh-family-per-workspace",
  hooks: {
    before: [
      {
        matcher: (ctx: { path?: string }) => REUSE_DETECTING_PATHS.has(ctx.path ?? ""),
        handler: createAuthMiddleware(async (ctx) => {
          const adapter = ctx.context.adapter;
          let workspace: string | undefined;
          ctx.context.adapter = {
            ...adapter,
            findOne: (async (query) => {
              const row = await adapter.findOne<{ referenceId?: unknown }>(query);
              const referenceId = row?.referenceId;
              if (query.model === "oauthRefreshToken" && keys(query.where, "token") && typeof referenceId === "string") {
                workspace ??= referenceId;
              }
              return row;
            }) as typeof adapter.findOne,
            deleteMany: (query) => {
              const family =
                TOKEN_MODELS.has(query.model) && keys(query.where, "clientId") && keys(query.where, "userId") && !keys(query.where, "referenceId");
              if (!workspace || !family) return adapter.deleteMany(query);
              return adapter.deleteMany({ ...query, where: [...query.where, { field: "referenceId", value: workspace }] });
            },
          };
        }),
      },
    ],
  },
} satisfies BetterAuthPlugin;
