import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { resolveLocale } from "../i18n/locales";
import { cookieTimeZone } from "../i18n/time-zones";

/** The console's language for this request: the locale cookie, else `Accept-Language`. Reads nothing else. */
export const getRequestLocale = createServerFn({ method: "GET" }).handler(() => {
  const { headers } = getRequest();
  return resolveLocale(headers.get("cookie"), headers.get("accept-language"));
});

/** The viewer's time zone for this request: the cookie the browser set, else null (a first visit). */
export const getRequestTimeZone = createServerFn({ method: "GET" }).handler(() => cookieTimeZone(getRequest().headers.get("cookie")) ?? null);
