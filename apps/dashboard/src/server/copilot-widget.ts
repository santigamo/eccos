import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { getAuthForRequest } from "../auth/request-auth";
import { resolveSession } from "../auth/session";
import { copilotKey } from "./copilot-jwt";

/**
 * The Avisso support widget that hosts the copilot (docs/auth-tenancy-contract.md, "Support
 * copilot"). It loads only while the copilot is on and Avisso is configured, and only for a
 * signed-in user, identified by the user id alone: no email or name reaches Avisso.
 */

export interface CopilotWidget {
  scriptUrl: string;
  websiteToken: string;
  /** `Avisso.identify`: the user id and its HMAC, which Avisso checks with `hmacMandatory`. */
  identify: { id: string; hash: string };
}

export interface AvissoConfig {
  origin: string;
  websiteToken: string;
  hmacSecret: string;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** https, or http on localhost for development; anything else loads nothing. */
export function avissoOrigin(value: string | undefined): string | null {
  try {
    const url = new URL(value?.trim() ?? "");
    if (url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname))) return url.origin;
  } catch {}
  return null;
}

/** Null unless the copilot is on (`copilotKey`) and Avisso's origin, website token and HMAC secret are set. */
export function avissoConfig(vars: Cloudflare.Env): AvissoConfig | null {
  if (!copilotKey(vars)) return null;
  const origin = avissoOrigin(vars.AVISSO_ORIGIN);
  const websiteToken = vars.AVISSO_WEBSITE_TOKEN?.trim();
  const hmacSecret = vars.AVISSO_HMAC_SECRET;
  if (!origin || !websiteToken || !hmacSecret?.trim()) return null;
  return { origin, websiteToken, hmacSecret };
}

/** Avisso's identify check: HMAC-SHA256 of the id, keyed with the widget's secret, in lowercase hex. */
export async function identifyHash(secret: string, id: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(id));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function copilotWidgetFor(config: AvissoConfig, userId: string): Promise<CopilotWidget> {
  return {
    scriptUrl: `${config.origin}/widget.js`,
    websiteToken: config.websiteToken,
    identify: { id: userId, hash: await identifyHash(config.hmacSecret, userId) },
  };
}

export const getCopilotWidget = createServerFn({ method: "GET" }).handler(async (): Promise<CopilotWidget | null> => {
  const config = avissoConfig(env);
  if (!config) return null;
  const request = getRequest();
  const session = await resolveSession(getAuthForRequest(request, env), request);
  return session ? copilotWidgetFor(config, session.userId) : null;
});
