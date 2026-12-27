import { withTimeout } from "./with-timeout";

const READ_LIMIT_MS = 3_000;

/** What Cloudflare says of a failed Durable Object call. */
export function objectErrorFlags(error: unknown): { retryable: boolean; overloaded: boolean; remote: boolean } {
  const { retryable, overloaded, remote } = (error ?? {}) as Record<string, unknown>;
  return { retryable: retryable === true, overloaded: overloaded === true, remote: remote === true };
}

/** A Durable Object read, tried once more when it hangs or loses its connection. `read` must write
 * nothing and take a new stub each time. The second try has no limit: a slow answer is still one. */
export async function repeatRead<T>(name: string, read: () => Promise<T>, limitMs = READ_LIMIT_MS): Promise<T> {
  const hung = new Error("read limit reached");
  try {
    return await withTimeout(read(), limitMs, hung);
  } catch (error) {
    const { retryable, overloaded } = objectErrorFlags(error);
    if (error !== hung && (!retryable || overloaded)) throw error;
    console.warn(JSON.stringify({ level: "warn", event: "object_read_repeated", read: name, reason: error === hung ? "hung" : "retryable" }));
    return read();
  }
}
