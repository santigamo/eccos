import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { pickConnectLanguage } from "../lib/connect-flow/language";

/** The connect flow's language, from the request's `Accept-Language`. Reads nothing else. */
export const getConnectLanguage = createServerFn({ method: "GET" }).handler(() =>
  pickConnectLanguage(getRequest().headers.get("accept-language")),
);
