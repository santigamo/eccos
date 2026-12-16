/** The viewer's IANA time zone, set by the browser so the server renders the first paint in it. */
export const TIME_ZONE_COOKIE = "eccos-tz";

/** What the server renders in before the browser has said its zone (a first visit). */
export const FALLBACK_TIME_ZONE = "UTC";

/** The IANA zone `value` names, spelled as this runtime spells it; null for a fixed offset or an unknown zone. */
export function canonicalTimeZone(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 64 || /^[+-]/.test(value)) return null;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** The zone stored in a `Cookie` header, if it is one this runtime knows. */
export function cookieTimeZone(cookieHeader: string | null | undefined): string | undefined {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, value = ""] = part.trim().split("=");
    if (name !== TIME_ZONE_COOKIE) continue;
    try {
      const zone = canonicalTimeZone(decodeURIComponent(value));
      if (zone) return zone;
    } catch {
      // A malformed value: a later cookie of the same name may still hold one.
    }
  }
  return undefined;
}

/** The zone the browser runs in, when it says one. */
export function browserTimeZone(): string | undefined {
  try {
    return canonicalTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? undefined;
  } catch {
    return undefined;
  }
}

/** A year-long, site-wide cookie; `secure` off only for http://localhost. */
export function timeZoneCookie(zone: string, secure: boolean): string {
  return `${TIME_ZONE_COOKIE}=${encodeURIComponent(zone)}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
}
