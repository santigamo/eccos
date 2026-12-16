import * as Sentry from "@sentry/cloudflare";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { getAuthForRequest } from "../auth/request-auth";
import { saveUserTimeZone } from "../auth/user-time-zone";

const input = z.object({ timeZone: z.string().min(1).max(64) }).strict();

/** The root calls this when the browser's zone differs from the stored one. Failing costs nothing a later visit would not fix. */
export const rememberUserTimeZone = createServerFn({ method: "POST" })
  .validator((value: unknown) => input.parse(value))
  .handler(async ({ data }): Promise<void> => {
    const request = getRequest();
    try {
      await saveUserTimeZone(getAuthForRequest(request, env), request, data.timeZone);
    } catch (error) {
      Sentry.captureException(error);
    }
  });
