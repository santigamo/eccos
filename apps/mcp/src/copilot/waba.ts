import type { AccountWabaResource } from "@eccos/gateway-contract";
import { z } from "zod";
import { type CopilotCall, CopilotError } from "./tool";

export const wabaIdInput = z.string().trim().min(1).max(64).optional().describe("The WABA id from the context. Omit it when the account has exactly one.");

export async function accountWabas({ actor, clients }: CopilotCall): Promise<AccountWabaResource[]> {
  return (await clients.gateway.listAccountResources(actor.accountId)).wabas;
}

/**
 * The WABA a call is about, from the actor's account only: the one named, the one owning
 * `phoneNumberId`, or the only one. Never anything about another account.
 */
export function chooseWaba(wabas: AccountWabaResource[], wabaId?: string, phoneNumberId?: string): AccountWabaResource {
  if (wabas.length === 0) throw new CopilotError("precondition_failed");
  if (wabaId !== undefined) {
    const named = wabas.find((waba) => waba.wabaId === wabaId);
    if (!named) throw new CopilotError("not_found");
    return named;
  }
  const candidates = phoneNumberId === undefined ? wabas : wabas.filter((waba) => waba.phones.some((phone) => phone.phoneNumberId === phoneNumberId));
  const [only] = candidates;
  if (!only) throw new CopilotError("not_found");
  if (candidates.length > 1) throw new CopilotError("invalid_arguments");
  return only;
}
