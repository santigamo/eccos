import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { resolveLocale } from "../i18n/locales";

/** The console's language for this request: the locale cookie, else `Accept-Language`. Reads nothing else. */
export const getRequestLocale = createServerFn({ method: "GET" }).handler(() => {
  const { headers } = getRequest();
  return resolveLocale(headers.get("cookie"), headers.get("accept-language"));
});
