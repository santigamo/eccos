import type { AccountWabaResource } from "@eccos/gateway-contract";
import { selectWaba } from "@eccos/gateway-contract/select-waba";
import { z } from "zod";
import { reconnectAdvice, whyDisconnected } from "./disconnect";
import { type Step, offer } from "./next";
import { type McpActor, ToolError, type ToolDeps } from "./registry";

/** The optional WABA selector every per-WABA tool takes. Never an account or organization id. */
export const wabaIdInput = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .optional()
  .describe("The WABA id from numbers_list. Omit it when the workspace has exactly one.");

/** Epoch ms as an ISO time, keeping null. */
export const isoTime = (ms: number | null) =>
  ms === null ? null : new Date(ms).toISOString();

const refusal =
  (deps: ToolDeps, actor: McpActor) =>
  (fact: string, ...steps: Step[]) =>
    new ToolError(offer(deps, actor, fact, ...steps).detail);

/**
 * The WABA a call is about, from the actor's own account only. With no `wabaId` the workspace's
 * only WABA is used, or the one WABA that owns `phoneNumberId` when the caller named a phone;
 * otherwise, or with an id the account does not own, the agent is told which ids exist here.
 * `active` refuses a WABA that is not active (sends need one). `listed` is the account's WABAs when
 * the caller already read them. Nothing about any other account is ever looked up or named, and a
 * tool is named only when this connection may call it.
 */
export async function ownedWaba(
  deps: ToolDeps,
  actor: McpActor,
  wabaId: string | undefined,
  {
    phoneNumberId,
    active = false,
    listed,
  }: { phoneNumberId?: string; active?: boolean; listed?: AccountWabaResource[] } = {},
): Promise<AccountWabaResource> {
  const refuse = refusal(deps, actor);
  const wabas = listed ?? (await deps.for("view").gateway.listAccountResources(actor.accountId)).wabas;
  if (wabas.length === 0) {
    throw refuse(
      "No WhatsApp Business account is connected to this workspace yet.",
      {
        tool: "connect_link_create",
        call: "Call connect_link_create and give the person the link.",
      },
    );
  }
  const ids = wabas.map((waba) => waba.wabaId).sort();
  if (wabaId !== undefined && !ids.includes(wabaId)) {
    throw refuse(
      `WABA ${wabaId} is not connected to this workspace. Its WABAs are: ${ids.join(", ")}.`,
      {
        tool: "numbers_list",
        call: "Call numbers_list to see them.",
      },
    );
  }
  const byPhone =
    phoneNumberId === undefined
      ? []
      : wabas.filter((waba) =>
          waba.phones.some((phone) => phone.phoneNumberId === phoneNumberId),
        );
  if (
    wabaId === undefined &&
    phoneNumberId !== undefined &&
    byPhone.length === 0
  ) {
    throw refuse(
      `Phone number id ${phoneNumberId} is not registered in this workspace.`,
      {
        tool: "numbers_list",
        call: "Call numbers_list to see every phone with its WABA.",
      },
    );
  }
  const chosen =
    wabaId ??
    (ids.length === 1
      ? ids[0]
      : byPhone.length === 1
        ? byPhone[0]?.wabaId
        : undefined);
  if (chosen === undefined) {
    throw refuse(
      `This workspace has ${ids.length} WhatsApp Business accounts: ${ids.join(", ")}. Call again with wabaId set to one of them.`,
      {
        tool: "numbers_list",
        call: "Call numbers_list to see the numbers on each.",
      },
    );
  }
  const waba = selectWaba(actor.accountId, wabas, chosen, true, "any");
  if (active && waba.status === "failed") {
    throw refuse(
      `WABA ${waba.wabaId} failed provisioning${waba.provisioningError ? ` (${waba.provisioningError})` : ""}, so nothing can be sent from it.`,
      { tool: "number_recheck", call: "Call number_recheck with this wabaId to retry." },
      { tool: "numbers_list", call: "Call numbers_list to see whether a retry has finished its setup." },
    );
  }
  if (active && waba.status === "disconnected") {
    throw new ToolError(
      reconnectAdvice(waba, actor, deps, `WABA ${waba.wabaId} is disconnected: ${whyDisconnected(waba)} Nothing can be sent from it.`).detail,
    );
  }
  if (active && waba.status !== "active") {
    throw refuse(
      `WABA ${waba.wabaId} is still being set up, so nothing can be sent from it yet.`,
      { tool: "numbers_list", call: "Call numbers_list to follow its provisioning." },
      { tool: "number_recheck", call: "If it stays pending, call number_recheck." },
    );
  }
  return waba;
}

/** The phone a send leaves from: the one named, or the WABA's only phone. */
export function ownedPhone(
  deps: ToolDeps,
  actor: McpActor,
  waba: AccountWabaResource,
  phoneNumberId: string | undefined,
): string {
  const refuse = refusal(deps, actor);
  const ids = waba.phones.map((phone) => phone.phoneNumberId).sort();
  if (phoneNumberId !== undefined) {
    if (ids.includes(phoneNumberId)) return phoneNumberId;
    throw refuse(
      `Phone number id ${phoneNumberId} is not registered on WABA ${waba.wabaId}.${ids.length > 0 ? ` Its phones are: ${ids.join(", ")}.` : ""}`,
      {
        tool: "numbers_list",
        call: "Call numbers_list to see every phone with its WABA.",
      },
    );
  }
  const [only] = ids;
  if (ids.length === 1 && only !== undefined) return only;
  if (ids.length === 0) {
    throw refuse(`WABA ${waba.wabaId} has no phone number registered yet.`, {
      tool: "numbers_list",
      call: "Call numbers_list to follow its provisioning.",
    });
  }
  throw refuse(
    `WABA ${waba.wabaId} has ${ids.length} phone numbers: ${ids.join(", ")}. Call again with phoneNumberId set to one of them.`,
  );
}

/** A WABA with stored traffic: active, or disconnected, which keeps its history and still receives. */
export async function trafficWaba(deps: ToolDeps, actor: McpActor, wabaId: string | undefined): Promise<AccountWabaResource> {
  const waba = await ownedWaba(deps, actor, wabaId);
  if (waba.status === "active" || waba.status === "disconnected") return waba;
  throw refusal(deps, actor)(`WABA ${waba.wabaId} is ${waba.status}, not active, so it has no messages or forwards yet.`, {
    tool: "numbers_list",
    call: "Call numbers_list to see why and what to do.",
  });
}

/** A cursor this server handed out: a row id, as a string. */
export const cursorInput = z.string().regex(/^\d{1,15}$/).optional().describe("nextCursor from the previous page.");

export const cursorOf = (cursor: string | undefined) => (cursor === undefined ? undefined : Number(cursor));

/** A date, or a date and time with Z or an offset, so no time depends on where the server runs. */
const ISO_8601 = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2}))?$/;

/**
 * An ISO 8601 time. Checked in a refinement, not zod's date-time pattern, which would add 400
 * characters to tools/list.
 */
export const timeInput = z
  .string()
  .max(40)
  .refine((value) => ISO_8601.test(value) && !Number.isNaN(Date.parse(value)), "an ISO 8601 time with Z or an offset, e.g. 2026-12-01T00:00:00Z")
  .describe("ISO 8601; a time needs Z or an offset.");

/** A time the schema accepted, as the one ISO form an audit line records. */
export const isoInput = (value: string) => new Date(Date.parse(value)).toISOString();
