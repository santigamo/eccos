#!/usr/bin/env bun
// Local preflight for the production deploy helpers (docs/deployment.md#production-config).
// Reads the gitignored wrangler.production.jsonc files and refuses obviously wrong values
// before anything is built or uploaded. It cannot see Cloudflare state, and raw
// `wrangler deploy` bypasses it.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { unstable_readConfig as readConfig } from "wrangler";
import { OAUTH_CLIENT_CLEANUP_CRON } from "../apps/dashboard/src/auth/oauth-client-cleanup";
import { contractTerms } from "../apps/dashboard/src/lib/contract";

// wrangler's Config resolves to `any` here (its types need a package it does not install), so
// callbacks name the fields they read.
type ServiceBinding = { binding: string; service: string; entrypoint?: string };
type RateLimitBinding = { name: string; namespace_id: string };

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
const dashboardTemplate = read("dashboard", "wrangler.jsonc");
// apps/mcp is optional: checked when its file exists, required by scripts/deploy-mcp.sh (--mcp).
const mcpPath = join(root, "apps", "mcp", "wrangler.production.jsonc");
const mcp = process.argv.includes("--mcp") || existsSync(mcpPath) ? read("mcp", "wrangler.production.jsonc") : null;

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
  // keep_vars keeps a var deleted from this file live: a removed "true" would go on minting copilot host tokens.
  if (dashboard.vars.COPILOT_ENABLED === undefined) {
    errors.push('dashboard vars has no COPILOT_ENABLED: set "false" (or "true"), since keep_vars keeps a deleted value live');
  }
  // On, the console loads Avisso's widget from this origin; the HMAC secret is a secret and not checked here.
  if (dashboard.vars.COPILOT_ENABLED === "true") {
    const avisso = String(dashboard.vars.AVISSO_ORIGIN ?? "");
    if (!avisso.startsWith("https://")) errors.push(`dashboard AVISSO_ORIGIN must be an https origin while COPILOT_ENABLED is "true", got "${avisso}"`);
    if (!String(dashboard.vars.AVISSO_WEBSITE_TOKEN ?? "").trim()) errors.push('dashboard AVISSO_WEBSITE_TOKEN must be set while COPILOT_ENABLED is "true"');
  }
  // The same for the contract: a removed version would go on being asked for and recorded.
  if (dashboard.vars.CONTRACT_VERSION === undefined) {
    errors.push('dashboard vars has no CONTRACT_VERSION: set "" (off) or the current version, since keep_vars keeps a deleted value live');
  } else if (dashboard.vars.CONTRACT_VERSION !== "" && !contractTerms(dashboard.vars)) {
    errors.push(
      "dashboard CONTRACT_VERSION is set but the contract is incomplete, so the console would keep it off: it needs a text version (up to 128 characters), https CONTRACT_URL_EN and CONTRACT_URL_ES, and CONTRACT_APPLIES_FROM as YYYY-MM-DD",
    );
  }
  const id = dashboard.d1_databases.find((db: { binding: string; database_id?: string }) => db.binding === "DB")?.database_id ?? "";
  if (!id || /^[0-]+$/.test(id)) errors.push("dashboard DB database_id is missing or the template placeholder");
}

// A connect session's customer lands on the console's connect page, the only one that runs coexistence.
if (gateway && dashboard && gateway.vars.CONSOLE_PUBLIC_URL !== dashboard.vars.BETTER_AUTH_URL) {
  errors.push(
    `gateway CONSOLE_PUBLIC_URL must equal the dashboard's BETTER_AUTH_URL, got "${String(gateway.vars.CONSOLE_PUBLIC_URL ?? "")}": connect sessions could not connect WhatsApp Business app numbers`,
  );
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
    (service: ServiceBinding) => service.binding === "FUNNEL_MAIL" && service.service === dashboard.name && service.entrypoint === "FunnelMailRPC",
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
  // The same for proactive alerts: a removed "true" would keep raising banners and emails.
  if (billing && gateway.vars.PROACTIVE_ALERTS_ENABLED === undefined) {
    errors.push('gateway billing is on but vars has no PROACTIVE_ALERTS_ENABLED: set "false" (or "true"), since keep_vars keeps a deleted value live');
  }
  if (billing && !(dashboard.triggers.crons ?? []).some((cron: string) => cron !== OAUTH_CLIENT_CLEANUP_CRON)) {
    errors.push(
      `dashboard billing is on but triggers.crons has no trigger besides the hourly "${OAUTH_CLIENT_CLEANUP_CRON}": the daily reconcile would never run`,
    );
  }
}

// The MCP server trusts tokens for its own URL from the console, and reaches both by binding.
if (mcp && dashboard && gateway) {
  const resource = String(mcp.vars.MCP_RESOURCE ?? "");
  const url = URL.canParse(resource) ? new URL(resource) : null;
  if (url?.protocol !== "https:" || url.pathname !== "/mcp" || url.search || url.hash) {
    errors.push(`mcp MCP_RESOURCE must be an https URL ending in /mcp (the server's only route), got "${resource}"`);
  }
  if (resource !== dashboard.vars.MCP_RESOURCE) {
    errors.push(`mcp MCP_RESOURCE "${resource}" differs from the dashboard's "${dashboard.vars.MCP_RESOURCE}": every token would be refused`);
  }
  const authUrl = String(dashboard.vars.BETTER_AUTH_URL ?? "");
  // The console issues tokens with its bare origin as issuer, whatever path BETTER_AUTH_URL carries.
  const consoleOrigin = URL.canParse(authUrl) ? new URL(authUrl).origin : authUrl;
  for (const name of ["ISSUER", "CONSOLE_ORIGIN"]) {
    if (mcp.vars[name] !== consoleOrigin) errors.push(`mcp ${name} must equal the dashboard BETTER_AUTH_URL "${consoleOrigin}", got "${mcp.vars[name]}"`);
  }
  const bound = (binding: string, service: string, entrypoint: string) =>
    mcp.services?.some((s: ServiceBinding) => s.binding === binding && s.service === service && s.entrypoint === entrypoint);
  if (!bound("CONSOLE", dashboard.name ?? "", "ConsoleRPC")) errors.push(`mcp services needs CONSOLE bound to "${dashboard.name}" (entrypoint ConsoleRPC)`);
  if (!bound("GATEWAY", gateway.name ?? "", "GatewayRPC")) errors.push(`mcp services needs GATEWAY bound to "${gateway.name}" (entrypoint GatewayRPC)`);
  const host = url?.hostname ?? "";
  const patterns: string[] = (mcp.routes ?? []).map((route: string | { pattern: string }) => (typeof route === "string" ? route : route.pattern));
  // The whole host: discovery lives under /.well-known, next to /mcp.
  if (!patterns.some((pattern) => pattern === host || pattern === `${host}/*`)) {
    errors.push(`mcp routes serve no route for all of "${host}" (the MCP_RESOURCE host, or "${host}/*"): clients could not reach it`);
  }
  if (mcp.workers_dev !== false) errors.push("mcp workers_dev must be false: the server answers only its MCP_RESOURCE host");
  if (!(mcp.ratelimits ?? []).some((limit: RateLimitBinding) => limit.name === "MCP_RATE_LIMITER")) {
    errors.push("mcp ratelimits has no MCP_RATE_LIMITER: every request would fail");
  }
  const taken = new Set((gateway.ratelimits ?? []).map((limit: RateLimitBinding) => limit.namespace_id));
  for (const limit of mcp.ratelimits ?? []) {
    if (taken.has(limit.namespace_id)) errors.push(`mcp rate limit namespace_id ${limit.namespace_id} is the gateway's too: they would share counters`);
  }
}

// The template's flags are behaviour the code relies on (global_fetch_strictly_public is the CIMD fetch's SSRF boundary).
if (dashboard && dashboardTemplate) {
  for (const flag of dashboardTemplate.compatibility_flags) {
    if (!dashboard.compatibility_flags.includes(flag)) errors.push(`dashboard compatibility_flags lacks "${flag}", which wrangler.jsonc sets`);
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
