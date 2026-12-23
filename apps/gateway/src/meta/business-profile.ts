import { type CoreConfig, graphBaseUrl } from "@eccos/core/config-schema";
import { asRecord, graphError } from "./connect-api";

/**
 * GET /<phone_number_id>/whatsapp_business_profile?fields=vertical, answered as
 * `{"data": [{"vertical": "HEALTH", "messaging_product": "whatsapp"}]}`: whether the number's
 * business category is health. Null when Meta names none in its answer.
 */
export async function readHealthCategory(
  cfg: Pick<CoreConfig, "META_GRAPH_VERSION">,
  phoneNumberId: string,
  token: string,
): Promise<boolean | null> {
  const res = await fetch(`${graphBaseUrl(cfg)}/${encodeURIComponent(phoneNumberId)}/whatsapp_business_profile?fields=vertical`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw graphError("whatsapp_business_profile", res, json);
  const data = asRecord(json)?.data;
  const vertical = Array.isArray(data) ? asRecord(data[0])?.vertical : undefined;
  return typeof vertical === "string" ? vertical === "HEALTH" : null;
}
