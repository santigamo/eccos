import { isBsuid } from "./bsuid";
import { graphBaseUrl, type MetaAppConfig } from "./config-schema";

export type SendResult =
  /** `waId` is the number Meta resolved the recipient to (the BSUID for a BSUID send); null if the response omits it. */
  | { ok: true; id: string; waId: string | null }
  | { ok: false; status: number; error: unknown };

/**
 * Send a message through the Meta Cloud API. `body` is the caller-supplied Meta
 * message object (everything except `messaging_product`, which we inject), e.g.
 * `{ to, type: "template", template: {...} }`. A `to` that is a BSUID is sent as
 * Meta's `recipient`, the field Meta addresses a business-scoped user id by.
 */
export async function sendMessage(
  cfg: MetaAppConfig,
  body: Record<string, unknown>,
): Promise<SendResult> {
  const answer = await postToMessages(cfg, addressed(body));
  if (!answer.ok) return answer;
  const json = answer.json as
    | { contacts?: Array<{ wa_id?: string; user_id?: string }>; messages?: Array<{ id?: string }> }
    | null;

  const id = json?.messages?.[0]?.id;
  if (!id) return { ok: false, status: answer.status, error: json };

  const contact = json?.contacts?.[0];
  return { ok: true, id, waId: contact?.wa_id ?? contact?.user_id ?? null };
}

/** Mark an incoming message as read, and show the typing indicator when `body` has Meta's `typing_indicator`. */
export async function markRead(
  cfg: MetaAppConfig,
  body: Record<string, unknown>,
): Promise<{ ok: true } | Extract<SendResult, { ok: false }>> {
  const answer = await postToMessages(cfg, body);
  if (!answer.ok) return answer;
  const { status, json } = answer;
  return (json as { success?: boolean } | null)?.success === true ? { ok: true } : { ok: false, status, error: json };
}

async function postToMessages(
  cfg: MetaAppConfig,
  body: Record<string, unknown>,
): Promise<{ ok: true; status: number; json: unknown } | Extract<SendResult, { ok: false }>> {
  const phoneNumberId = cfg.META_PHONE_NUMBER_ID;
  if (!phoneNumberId) {
    return { ok: false, status: 0, error: "META_PHONE_NUMBER_ID is not configured" };
  }
  const url = `${graphBaseUrl(cfg)}/${phoneNumberId}/messages`;

  let res: Response;
  try {
    res = await (cfg.fetch ?? fetch)(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${cfg.META_ACCESS_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }

  const json: unknown = await res.json().catch(() => null);
  return res.ok ? { ok: true, status: res.status, json } : { ok: false, status: res.status, error: json };
}

/** A failure that may still have been delivered: no answer (network, timeout), a Graph 5xx, or a 2xx without a message id. */
export function sendOutcomeUnknown(result: SendResult): boolean {
  return !result.ok && (result.status === 0 || result.status >= 500 || result.status < 300);
}

/** Graph `error.code` for a rejected access token. */
export const GRAPH_CODE_OAUTH = 190;

export type MetaErrorCodes = { errorCode: number | null; errorSubcode: number | null; errorType: string | null };

/** The codes of a failed send's Graph error envelope; never its free-text message, which can echo user data. */
export function metaErrorCodes(error: unknown): MetaErrorCodes {
  const inner = error && typeof error === "object" ? (error as { error?: Record<string, unknown> }).error : undefined;
  return {
    errorCode: typeof inner?.code === "number" ? inner.code : null,
    errorSubcode: typeof inner?.error_subcode === "number" ? inner.error_subcode : null,
    errorType: typeof inner?.type === "string" ? inner.type : null,
  };
}

function addressed(body: Record<string, unknown>): Record<string, unknown> {
  if (typeof body.to !== "string" || !isBsuid(body.to)) return body;
  const { to, ...rest } = body;
  return { ...rest, recipient: to };
}
