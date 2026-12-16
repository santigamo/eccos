import type { OwnerBusiness } from "@eccos/gateway-contract";
import { type Cfg, read } from "./waba-diagnostics";

/** Meta's `owner_business_info`, with a numeric id and a name safe to show (no control or format characters). */
export function ownerOf(value: unknown): OwnerBusiness | null {
  const owner = value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  if (typeof owner?.id !== "string" || !/^\d{1,32}$/.test(owner.id)) return null;
  const name = typeof owner.name === "string" ? owner.name.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim() : "";
  const shown = Array.from(name).slice(0, 80).join("").trimEnd();
  return { id: owner.id, name: shown || null };
}

/** The portfolio that owns the WABA, read with its own token; null when Meta does not say, never a throw. */
export async function readWabaOwner(cfg: Cfg, wabaId: string, token: string): Promise<OwnerBusiness | null> {
  const answer = await read(cfg, `${wabaId}?fields=owner_business_info`, token).catch(() => null);
  return answer && "value" in answer ? ownerOf((answer.value as Record<string, unknown>).owner_business_info) : null;
}
