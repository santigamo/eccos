import * as Sentry from "@sentry/cloudflare";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { getAuthForRequest } from "../auth/request-auth";
import { saveUserLocale } from "../auth/user-locale";
import { LOCALES } from "../i18n/locales";

const input = z.object({ locale: z.enum(LOCALES) }).strict();

/** The user menu's and the connect flow's switchers call this after they set the cookie. Failing costs nothing a reload would not fix. */
export const rememberUserLocale = createServerFn({ method: "POST" })
  .validator((value: unknown) => input.parse(value))
  .handler(async ({ data }): Promise<void> => {
    const request = getRequest();
    try {
      await saveUserLocale(getAuthForRequest(request, env), request, data.locale);
    } catch (error) {
      Sentry.captureException(error);
    }
  });
