import type { ForwardError } from "./index";

/** `forwardOne`'s wording for an answer outside 2xx. */
const HTTP_FAILURE = /^subscriber returned (\d{3})\b/;

/** A delivery's stored `last_error` as a short code and the HTTP status, so the sentence stays internal. */
export function forwardFailure(lastError: string | null): { httpStatus: number | null; error: ForwardError | null } {
  if (lastError === null) return { httpStatus: null, error: null };
  const http = HTTP_FAILURE.exec(lastError);
  if (http) return { httpStatus: Number(http[1]), error: "http_error" };
  return { httpStatus: null, error: /timeout|timed out/i.test(lastError) ? "timeout" : "unreachable" };
}
