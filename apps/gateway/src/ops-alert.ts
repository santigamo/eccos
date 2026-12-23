/**
 * Operator alerts to the Telegram HQ forum (eccos-r8x0).
 *
 * Why this exists: a failed forward used to leave nothing but `last_error`
 * inside the customer's own Durable Object, with no log line and no alert. The
 * redirect bug (eccos-ugb6) failed every forward for every account for weeks,
 * and the operator heard about it from a customer's email.
 *
 * The contract:
 * - Off unless all three secrets are set (`OPS_TELEGRAM_BOT_TOKEN`,
 *   `OPS_TELEGRAM_CHAT_ID`, `OPS_TELEGRAM_THREAD_ID`). Self-hosters and tests
 *   never reach Telegram.
 * - One attempt, never retried: a dropped connection can arrive after Telegram
 *   already posted the message, and a retry would post it twice.
 * - Never throws: a failed alert must not break the delivery bookkeeping that
 *   triggered it.
 * - `message_thread_id` is checked in the reply. Without it Telegram posts to
 *   the forum's General channel and still answers `ok: true`.
 * - No identifiers in the text: only the kind of problem, enums and counts, never
 *   an id, name or number, message content or free text. A caller passes the ids
 *   apart; they go to one log line under a random reference, and the message
 *   carries only that reference (docs/operations.md, "From an ops alert to the customer").
 * - The bot token travels in the URL, so neither the URL nor a fetch error that
 *   could quote it is ever logged.
 */

export interface OpsAlertEnv {
  OPS_TELEGRAM_BOT_TOKEN?: string;
  OPS_TELEGRAM_CHAT_ID?: string;
  OPS_TELEGRAM_THREAD_ID?: string;
}

/** Whom an alert is about: logged beside its reference, never sent. */
export type OpsAlertIds = Partial<Record<"accountId" | "wabaId" | "phoneNumberId" | "entityId", string | null>>;

export type OpsAlertResult = "disabled" | "sent" | "failed";

const OPS_ALERT_TIMEOUT_MS = 5_000;

function opsTarget(env: OpsAlertEnv): { token: string; chatId: string; threadId: number } | null {
  const token = env.OPS_TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.OPS_TELEGRAM_CHAT_ID?.trim();
  const threadId = Number(env.OPS_TELEGRAM_THREAD_ID);
  return token && chatId && Number.isInteger(threadId) && threadId > 0 ? { token, chatId, threadId } : null;
}

export function opsAlertsEnabled(env: OpsAlertEnv): boolean {
  return opsTarget(env) !== null;
}

/** `ids` is null when the alert is about no customer in particular: it then carries no reference. */
export async function sendOpsAlert(
  env: OpsAlertEnv,
  text: string,
  ids: OpsAlertIds | null,
  fetchImpl: typeof fetch = fetch,
): Promise<OpsAlertResult> {
  const target = opsTarget(env);
  if (!target) return "disabled";
  const { token, chatId, threadId } = target;
  const ref = ids && Object.values(ids).some(Boolean) ? logReference(ids) : null;

  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // Plain text on purpose: an error string with an underscore or a bracket
      // would break Markdown parsing and the alert would be rejected.
      body: JSON.stringify({
        chat_id: chatId,
        message_thread_id: threadId,
        text: ref ? `${text}\nRef ${ref}` : text,
        link_preview_options: { is_disabled: true },
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(OPS_ALERT_TIMEOUT_MS),
    });
    const reply = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: { message_thread_id?: number };
    } | null;
    if (res.ok && reply?.ok && reply.result?.message_thread_id === threadId) return "sent";
    logAlertProblem("send-rejected", { status: res.status });
    return "failed";
  } catch (error) {
    logAlertProblem("send-error", { kind: error instanceof Error ? error.name : typeof error });
    return "failed";
  }
}

/** Logged before the send: a post that timed out may still have reached Telegram. */
function logReference(ids: OpsAlertIds): string {
  // Random, never derived from an id: a hash of one could be brute-forced.
  const ref = [...crypto.getRandomValues(new Uint8Array(4))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  console.log(JSON.stringify({ level: "info", area: "ops-alert", event: "alert-reference", ref, ...ids }));
  return ref;
}

function logAlertProblem(event: string, extra: Record<string, string | number>): void {
  console.warn(JSON.stringify({ level: "warn", area: "ops-alert", event, ...extra }));
}
