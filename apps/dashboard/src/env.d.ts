import type { GatewayApi } from "@eccos/gateway-contract";

// Tighten the generated `env.GATEWAY` binding type.
//
// `wrangler types` emits `GATEWAY` as a bare cross-worker `Service` — it can't
// resolve the remote `GatewayRPC` entrypoint's shape — which is why `withGateway`
// otherwise needs an `as unknown as GatewayApi` cast. Here we re-type the binding
// as a `Service` over the shared contract. Intersecting with
// `Rpc.WorkerEntrypointBranded` satisfies `Service`'s generic constraint (a plain
// interface isn't RPC-branded, so `Service<GatewayApi>` alone is rejected) and
// yields a stub that is assignable to `GatewayApi`, so the cast can be dropped.
declare global {
  namespace Cloudflare {
    interface Env {
      META_APP_ID?: string;
      META_ES_CONFIG_ID?: string;
      /** Eccos Cloud billing; all unset (the default) turns it off. */
      CREEM_API_KEY?: string;
      CREEM_WEBHOOK_SECRET?: string;
      CREEM_PRODUCT_ID?: string;
      RESELLER_USER_IDS?: string;
      /** Funnel emails (docs/auth-email-delivery.md); unset only logs. */
      FUNNEL_RECCADO_API_KEY?: string;
      FUNNEL_RECCADO_ENDPOINT?: string;
      /** Signs the support copilot's host tokens; never leaves the console. */
      COPILOT_TOKEN_SECRET?: string;
      COPILOT_QUOTA_SETUP?: string;
      COPILOT_QUOTA_PAID?: string;
      /** The Avisso widget (vars), loaded only while the copilot is on. */
      AVISSO_ORIGIN?: string;
      AVISSO_WEBSITE_TOKEN?: string;
      /** Avisso's identify HMAC key (secret); never leaves the console. */
      AVISSO_HMAC_SECRET?: string;
      /** The contract workspaces accept (docs/deployment.md#contract); off while CONTRACT_VERSION is "". */
      CONTRACT_URL_EN?: string;
      CONTRACT_URL_ES?: string;
      CONTRACT_APPLIES_FROM?: string;
      GATEWAY: Service<GatewayApi & Rpc.WorkerEntrypointBranded>;
    }
  }
}
