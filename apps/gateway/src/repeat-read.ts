import { withTimeout } from "./with-timeout";

const READ_LIMIT_MS = 3_000;

/** What Cloudflare says of a failed Durable Object call. */
export function objectErrorFlags(error: unknown): { retryable: boolean; overloaded: boolean; remote: boolean } {
  const { retryable, overloaded, remote } = (error ?? {}) as Record<string, unknown>;
  return { retryable: retryable === true, overloaded: overloaded === true, remote: remote === true };
}

const HUNG = new Error("read limit reached");

/** A Durable Object read, tried once more when it hangs or loses its connection. `read` must write
 * nothing and take a new stub each time. After a hang, the first answer to arrive wins: the first
 * call may only have been slow. */
export async function repeatRead<T>(name: string, read: () => Promise<T>, limitMs = READ_LIMIT_MS): Promise<T> {
  const first = read();
  try {
    return await withTimeout(first, limitMs, HUNG);
  } catch (error) {
    const hung = error === HUNG;
    const { retryable, overloaded } = objectErrorFlags(error);
    if (!hung && (!retryable || overloaded)) throw error;
    console.warn(JSON.stringify({ level: "warn", event: "object_read_repeated", read: name, reason: hung ? "hung" : "retryable" }));
    const second = read();
    return hung ? Promise.any([first, second]).catch(() => second) : second;
  }
}
