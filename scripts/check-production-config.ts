#!/usr/bin/env bun
// Local preflight for the production deploy helpers (docs/deployment.md#production-config).
// Reads the gitignored wrangler.production.jsonc files and refuses obviously wrong values
// before anything is built or uploaded. It cannot see Cloudflare state, and raw
// `wrangler deploy` bypasses it.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { unstable_readConfig as readConfig } from "wrangler";
import { OAUTH_CLIENT_CLEANUP_CRON } from "../apps/dashboard/src/auth/oauth-client-cleanup";

const root = join(import.meta.dir, "..");
const errors: string[] = [];

function read(app: string, file: string) {
  const path = join(root, "apps", app, file);
  if (!existsSync(path)) {
    errors.push(`apps/${app}/${file} is missing`);
    return null;
  }
  return readConfig({ config: path });
}

const gateway = read("gateway", "wrangler.production.jsonc");
const dashboard = read("dashboard", "wrangler.production.jsonc");
const gatewayTemplate = read("gateway", "wrangler.jsonc");

if (gateway) {
  const url = String(gateway.vars.GATEWAY_PUBLIC_URL ?? "");
  if (!url.startsWith("https://")) errors.push(`gateway GATEWAY_PUBLIC_URL must be an https origin, got "${url}"`);
}

if (dashboard) {
  const authUrl = String(dashboard.vars.BETTER_AUTH_URL ?? "");
  if (!authUrl.startsWith("https://")) errors.push(`dashboard BETTER_AUTH_URL must be an https origin, got "${authUrl}"`);
  // The audience of every OAuth access token; the console refuses to start without it.
  const mcpResource = String(dashboard.vars.MCP_RESOURCE ?? "");
  if (!mcpResource.startsWith("https://")) errors.push(`dashboard MCP_RESOURCE must be an https URL, got "${mcpResource}"`);
  // Anonymous client registration is bounded by deleting unused clients every hour.
  if (!(dashboard.triggers.crons ?? []).includes(OAUTH_CLIENT_CLEANUP_CRON)) {
    errors.push(`dashboard triggers.crons must include "${OAUTH_CLIENT_CLEANUP_CRON}": unused OAuth clients would never be deleted`);
  }
  const id = dashboard.d1_databases.find((db) => db.binding === "DB")?.database_id ?? "";
  if (!id || /^[0-]+$/.test(id)) errors.push("dashboard DB database_id is missing or the template placeholder");
}

if (gateway && dashboard && gateway.vars.META_GRAPH_VERSION !== dashboard.vars.META_GRAPH_VERSION) {
  errors.push(
    `META_GRAPH_VERSION differs: gateway ${gateway.vars.META_GRAPH_VERSION}, dashboard ${dashboard.vars.META_GRAPH_VERSION}`,
  );
}

// Billing is two switches that only make sense together: Creem on the dashboard and
// closed-by-default on the gateway. CREEM_API_KEY is a secret this script cannot see,
// so the dashboard's CREEM_PRODUCT_ID var stands for it.
if (gateway && dashboard) {
  const billing = Boolean(dashboard.vars.CREEM_PRODUCT_ID);
  const closed = gateway.vars.CONNECT_POLICY_DEFAULT === "closed";
  if (billing !== closed) {
    errors.push(
      billing
        ? "dashboard CREEM_PRODUCT_ID is set but gateway CONNECT_POLICY_DEFAULT is not \"closed\""
        : "gateway CONNECT_POLICY_DEFAULT is \"closed\" but dashboard CREEM_PRODUCT_ID is not set",
    );
  }
  const funnelMail = gateway.services?.some(
    (service) => service.binding === "FUNNEL_MAIL" && service.service === dashboard.name && service.entrypoint === "FunnelMailRPC",
  );
  // A warning, not an error: the binding can only come once the console exports FunnelMailRPC
  // (docs/deployment.md#funnel-release).
  if (billing && !funnelMail) {
    console.warn(
      `! gateway billing is on but services has no FUNNEL_MAIL binding to "${dashboard.name}" (entrypoint FunnelMailRPC): no funnel email is sent until it is added`,
    );
  }
  // keep_vars keeps a var deleted from this file live in Cloudflare: FUNNEL_PAUSES=off outlived
  // its removal once, so billing must state the switch.
  if (billing && gateway.vars.FUNNEL_PAUSES === undefined) {
    errors.push('gateway billing is on but vars has no FUNNEL_PAUSES: set "on" (or "off"), since keep_vars keeps a deleted value live');
  }
  if (billing && !(dashboard.triggers.crons ?? []).some((cron) => cron !== OAUTH_CLIENT_CLEANUP_CRON)) {
    errors.push(
      `dashboard billing is on but triggers.crons has no trigger besides the hourly "${OAUTH_CLIENT_CLEANUP_CRON}": the daily reconcile would never run`,
    );
  }
}

// Durable Object state and media live behind these; template drift must be deliberate.
if (gateway && gatewayTemplate) {
  for (const key of ["durable_objects", "migrations", "r2_buckets", "ratelimits"] as const) {
    if (JSON.stringify(gateway[key]) !== JSON.stringify(gatewayTemplate[key])) {
      errors.push(`gateway ${key} differs between wrangler.jsonc and wrangler.production.jsonc`);
    }
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(`✗ ${error}`);
  console.error("See docs/deployment.md#production-config");
  process.exit(1);
}
