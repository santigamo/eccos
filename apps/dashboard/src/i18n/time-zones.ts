/** The viewer's IANA time zone, set by the browser so the server renders the first paint in it. */
export const TIME_ZONE_COOKIE = "eccos-tz";

/** What the server renders in before the browser has said its zone (a first visit). */
export const FALLBACK_TIME_ZONE = "UTC";

/** An IANA zone this runtime can format in. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The zone stored in a `Cookie` header, if it is one this runtime knows. */
export function cookieTimeZone(cookieHeader: string | null | undefined): string | undefined {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, value = ""] = part.trim().split("=");
    if (name !== TIME_ZONE_COOKIE) continue;
    try {
      const zone = decodeURIComponent(value);
      if (isTimeZone(zone)) return zone;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** The zone the browser runs in, when it says one. */
export function browserTimeZone(): string | undefined {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isTimeZone(zone) ? zone : undefined;
  } catch {
    return undefined;
  }
}

/** A year-long, site-wide cookie; `secure` off only for http://localhost. */
export function timeZoneCookie(zone: string, secure: boolean): string {
  return `${TIME_ZONE_COOKIE}=${encodeURIComponent(zone)}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
}
