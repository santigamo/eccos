import { copilotResource } from "@eccos/console-contract";
import { jwtVerify, SignJWT } from "jose";
import { authConfigFromEnv } from "../auth/config";

/**
 * The support copilot's host token (docs/auth-tenancy-contract.md, "Support copilot"): a short
 * HS256 JWT the console mints and only the console verifies, so `COPILOT_TOKEN_SECRET` never
 * leaves this Worker. Its own `typ` and audience keep it from ever passing as a `/mcp` token.
 */

export const COPILOT_TOKEN_TYPE = "copilot+jwt";
export const COPILOT_TOKEN_TTL_SECONDS = 20 * 60;
const MIN_SECRET_BYTES = 32;

export interface CopilotKey {
  secret: Uint8Array;
  /** The console origin, the token's issuer. */
  issuer: string;
  /** The copilot resource, the token's audience. */
  resource: string;
}

export interface CopilotClaims {
  sub: string;
  org: string;
  sid: string;
  jti: string;
  exp: number;
}

/** The key while the copilot is on and its secret is set; null turns every mint and every token off. */
export function copilotKey(env: Cloudflare.Env): CopilotKey | null {
  if (env.COPILOT_ENABLED !== "true") return null;
  const secret = new TextEncoder().encode(env.COPILOT_TOKEN_SECRET ?? "");
  if (secret.byteLength < MIN_SECRET_BYTES) return null;
  const config = authConfigFromEnv(env);
  return { secret, issuer: new URL(config.baseURL).origin, resource: copilotResource(config.mcpResource) };
}

export async function signCopilotToken(key: CopilotKey, claims: Omit<CopilotClaims, "exp" | "jti">, now: number) {
  const jti = crypto.randomUUID();
  const iat = Math.floor(now / 1000);
  const exp = iat + COPILOT_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ org: claims.org, sid: claims.sid })
    .setProtectedHeader({ alg: "HS256", typ: COPILOT_TOKEN_TYPE })
    .setSubject(claims.sub)
    .setIssuer(key.issuer)
    .setAudience(key.resource)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .setJti(jti)
    .sign(key.secret);
  return { token, jti, expiresAt: exp };
}

const text = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The claims of a valid token for this key, or null: any other `typ`, audience, issuer, signature, or one expired or issued more than its TTL ago. */
export async function verifyCopilotToken(key: CopilotKey, token: string, now: number): Promise<CopilotClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key.secret, {
      algorithms: ["HS256"],
      typ: COPILOT_TOKEN_TYPE,
      issuer: key.issuer,
      audience: key.resource,
      requiredClaims: ["sub", "org", "sid", "jti", "iat", "exp"],
      maxTokenAge: COPILOT_TOKEN_TTL_SECONDS,
      // Minted and verified on different machines: an iat a few seconds ahead is clock skew, not forgery.
      clockTolerance: 5,
      currentDate: new Date(now),
    });
    const { sub, org, sid, jti, exp } = payload;
    return text(sub) && text(org) && text(sid) && text(jti) && typeof exp === "number" ? { sub, org, sid, jti, exp } : null;
  } catch {
    return null;
  }
}
