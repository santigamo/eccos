import type { AccountWabaResource, CoexistenceResource, WabaDisconnectReason, WabaHealthReason } from "@eccos/gateway-contract";
import { z } from "zod";
import { type Guidance, offer } from "./next";
import { type McpActor, ToolError, type ToolDeps, defineTool } from "./registry";
import { isoTime, ownedWaba, wabaIdInput } from "./scope";

const UNAVAILABLE_REASON = /^unavailable:(already_synced|history_sharing_off|not_permitted)(?:\||$)/;

const REFUSED = "not imported: Meta refused the import for this number. The number receives messages; if sending fails with Meta error 10 or 2593184, the person should check Meta billing for a credit line left by a previous provider.";

const SYNC_NOUN = {
  contacts: "Its WhatsApp Business app contacts were",
  history: "Its WhatsApp Business app chat history was",
} as const;

const REASON_COPY = {
  already_synced:
    "not imported: Meta allows that import once per number, and it was already used. To repeat it, the person should contact Eccos support.",
  history_sharing_off: "not imported: history sharing was off in the app when the number was connected.",
  not_permitted: REFUSED,
} as const;

/** The console's `disconnectedCopy` (lib/provisioning-copy.ts), for an agent. */
const DISCONNECT_REASON: Record<WabaDisconnectReason, string> = {
  account_deleted: "Meta reports the WhatsApp Business account was deleted.",
  partner_removed: "the business removed Eccos as a partner of the WhatsApp Business account.",
  app_uninstalled: "the business removed the Eccos app's access in Meta.",
  account_disabled: "Meta disabled the WhatsApp Business account.",
  not_found: "Meta no longer finds the WhatsApp Business account, or Eccos may not see it.",
  token_invalid: "Meta no longer accepts the access the business granted Eccos.",
  no_permission: "Eccos no longer has permission to use the WhatsApp Business account.",
};

/** The console's `syncUnavailableCopy` (lib/provisioning-copy.ts): one sentence per sync Meta refused. */
function syncUnavailable(coexistence: CoexistenceResource): string {
  const lines = (["contacts", "history"] as const).flatMap((kind) => {
    const requestId = kind === "contacts" ? coexistence.contactsRequestId : coexistence.historyRequestId;
    const reason = requestId?.match(UNAVAILABLE_REASON)?.[1] as keyof typeof REASON_COPY | undefined;
    return reason ? [`${SYNC_NOUN[kind]} ${REASON_COPY[reason]}`] : [];
  });
  return lines.length > 0 ? lines.join(" ") : "Some WhatsApp Business app data was not imported. The person should contact Eccos support.";
}

/** Why Meta stopped letting Eccos use a disconnected WABA. */
export const whyDisconnected = (waba: AccountWabaResource) =>
  waba.disconnection ? DISCONNECT_REASON[waba.disconnection.reason] : "Meta stopped letting Eccos use it.";

/**
 * What to tell the agent about one WABA, keyed on structured state exactly as the console's
 * Numbers page is (lib/provisioning-copy.ts, numbers-table.tsx), never on `provisioningError`.
 */
function wabaGuidance(waba: AccountWabaResource, actor: McpActor, deps: ToolDeps): Guidance {
  const { coexistence } = waba;
  if (waba.status === "disconnected") {
    return reconnectAdvice(waba, actor, deps, `Disconnected: ${whyDisconnected(waba)} Eccos can no longer send from it; messages Meta still delivers keep arriving.`);
  }
  if (waba.status === "failed") {
    const subject = waba.phones.length > 0 ? "This number is" : "This WhatsApp Business account is";
    // Once a once-only import was requested, connecting again would re-issue it: support only.
    if (coexistence.status === "expired") {
      return {
        detail: `${subject} not connected: the 24-hour window to import its WhatsApp Business app chat history ran out. Do not reconnect it; the person should contact Eccos support.`,
        nextTool: null,
      };
    }
    if (coexistence.status === "unconfirmed" || coexistence.contactsStartedAt !== null || coexistence.historyStartedAt !== null) {
      return {
        detail: `${subject} not connected: Eccos started importing its WhatsApp Business app data and could not confirm that Meta started it (Meta allows the import only once). Its WhatsApp Business app keeps working. Do not reconnect it, here or in another workspace; the person should contact Eccos support.`,
        nextTool: null,
      };
    }
    return offer(
      deps,
      actor,
      `${subject} not connected: Eccos could not finish the setup. If retrying and connecting it again both fail, the person should contact Eccos support.`,
      { tool: "number_recheck", call: "Call number_recheck to retry it." },
      { tool: "connect_link_create", call: "If it stays failed, call connect_link_create with replace: true and give the person the new link." },
    );
  }
  if (waba.status === "pending") {
    return offer(deps, actor, "Registered, but Eccos has not finished subscribing it to its Meta webhooks. Eccos keeps retrying on its own.", {
      tool: "number_recheck",
      call: "Call number_recheck to run that now.",
    });
  }
  if (waba.phones.length === 0) {
    return offer(
      deps,
      actor,
      "Connected, but this WhatsApp Business account has no business phone number yet. The person adds one in WhatsApp Manager and Eccos picks it up on its own within minutes; nothing needs reconnecting.",
      { tool: "number_recheck", call: "Call number_recheck once they have added it to check now." },
    );
  }
  const send = sendNote(waba);
  if (coexistence.status === "not_coexistence") {
    return {
      detail: `Live. It was connected as a WhatsApp Business app number, but Meta reports it is not one, so its app contacts and chat history were not imported and will not be.${send}`,
      nextTool: null,
    };
  }
  if (coexistence.status === "unavailable") return { detail: `Live. ${syncUnavailable(coexistence)}${send}`, nextTool: null };
  return { detail: send ? `Live: it receives messages.${send}` : "Live: it sends and receives messages.", nextTool: null };
}

/**
 * How a disconnected WABA comes back, after `fact`, by Meta's reason (docs: platforms.md,
 * `waba_disconnected`): a disabled account returns on its own when Meta lifts the ban, and a
 * deleted one cannot return.
 */
export function reconnectAdvice(waba: AccountWabaResource, actor: McpActor, deps: ToolDeps, fact: string): Guidance {
  const reason = waba.disconnection?.reason;
  if (reason === "account_disabled") {
    return {
      detail: `${fact} Reconnecting will not help: when Meta lifts the ban, Eccos reactivates it by itself. Do not ask the person to reconnect it.`,
      nextTool: null,
    };
  }
  if (reason === "account_deleted") {
    return { detail: `${fact} It cannot be reconnected; a workspace owner or admin removes it on the console's Numbers page.`, nextTool: null };
  }
  return offer(
    deps,
    actor,
    `${fact} If the account still exists, the person connects it again through a new connection link; otherwise a workspace owner or admin removes it on the console's Numbers page.`,
    { tool: "connect_link_create", call: "Call connect_link_create with replace: true and give them the link." },
  );
}

/** What an active number's sending state adds; empty once Meta has delivered one of its messages. */
function sendNote(waba: AccountWabaResource): string {
  const { send } = waba.capabilities;
  if (send.status === "blocked") {
    return ` Meta is refusing its messages (error ${send.blockCode ?? "unknown"}), so broadcasts and scheduled sends are held. If the error is 10 or 2593184 the person checks Meta billing for a credit line; 131042 is a payment method problem; 131031 or 368 means Meta restricted the account.`;
  }
  if (send.status === "unverified") {
    return " Sending is not verified yet: broadcasts and scheduled sends start once Meta delivers one message sent from it through Eccos.";
  }
  return "";
}

const provisioningStatus = z.enum(["pending", "active", "failed", "disconnected"]);

const wabaOutput = z.object({
  wabaId: z.string(),
  reference: z.string().nullable().describe("The platform's own id for this WABA."),
  status: provisioningStatus,
  reason: z.string().nullable().describe("Why it is not set up or was disconnected, as the API's code."),
  sessionId: z.string().nullable().describe("The connect session that last connected it."),
  phones: z.array(z.object({ phoneNumberId: z.string(), displayPhoneNumber: z.string() })),
  createdAt: z.string(),
  /** When provisioning last completed; null until it has. */
  connectedAt: z.string().nullable(),
  provisioningError: z.string().nullable().describe("A technical note for Eccos support; act on detail instead."),
  tokenExpiry: z.enum(["never", "expires", "unknown"]),
  tokenExpiresAt: z.string().nullable(),
  coexistence: z.object({
    onboardingType: z.enum(["standard", "coexistence"]),
    verifiedOnboardingType: z.enum(["standard", "coexistence"]).nullable(),
    status: z.enum(["not_applicable", "pending", "initiated", "unconfirmed", "unavailable", "not_coexistence", "expired"]),
    historyDeadlineAt: z.string().nullable(),
  }),
  readiness: z.enum(["pending", "failed", "disconnected", "send_blocked", "send_unverified", "ready"]),
  capabilities: z.object({
    receive: z.object({ status: z.enum(["unverified", "verified"]), verifiedAt: z.string().nullable() }),
    send: z.object({
      status: z.enum(["unverified", "verified", "blocked"]),
      changedAt: z.string().nullable(),
      blockCode: z.string().nullable(),
      suspect: z.boolean(),
    }),
    import: z.enum(["not_applicable", "pending", "imported", "partial", "not_imported"]),
  }),
  detail: z.string(),
  nextTool: z.string().nullable(),
});

export const numbersList = defineTool({
  name: "numbers_list",
  action: "view",
  stepUp: false,
  title: "List connected WhatsApp numbers",
  description: [
    "Lists the workspace's WhatsApp Business accounts (WABAs) and their phone numbers: provisioning status, what each number has proven",
    "(readiness, capabilities), the platform's reference, coexistence and token expiry. Each WABA's detail says what its state means and",
    "nextTool what to call. Use it to follow a new connection and to find the wabaId and phoneNumberId other tools take.",
  ].join(" "),
  inputSchema: z.object({
    reference: z.string().trim().min(1).max(128).optional().describe("Only the WABA with this platform reference."),
    status: provisioningStatus.optional().describe("Only WABAs in this provisioning status."),
  }),
  outputSchema: z.object({
    wabas: z.array(wabaOutput),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("view");
    const [{ wabas }, platform] = await Promise.all([gateway.listAccountResources(actor.accountId), gateway.listWabas(actor.accountId)]);
    const listed = new Map(platform.map((waba) => [waba.wabaId, waba]));
    if (wabas.length === 0) {
      return {
        wabas: [],
        ...offer(deps, actor, "No WhatsApp number is connected.", {
          tool: "connect_link_create",
          call: "Call connect_link_create and give the person the link; they connect a number through Embedded Signup.",
        }),
      };
    }
    const rows = wabas
      .filter((waba) => (input.reference === undefined || waba.reference === input.reference) && (input.status === undefined || waba.status === input.status))
      .sort((a, b) => a.wabaId.localeCompare(b.wabaId))
      .map((waba) => ({
        wabaId: waba.wabaId,
        reference: waba.reference,
        status: waba.status,
        reason: listed.get(waba.wabaId)?.reason ?? null,
        sessionId: listed.get(waba.wabaId)?.sessionId ?? null,
        phones: waba.phones.map(({ phoneNumberId, displayPhoneNumber }) => ({ phoneNumberId, displayPhoneNumber })),
        createdAt: new Date(waba.createdAt).toISOString(),
        connectedAt: isoTime(waba.provisionedAt),
        provisioningError: waba.provisioningError,
        tokenExpiry: waba.tokenExpiresAt === 0 ? ("never" as const) : waba.tokenExpiresAt === null ? ("unknown" as const) : ("expires" as const),
        tokenExpiresAt: waba.tokenExpiresAt ? isoTime(waba.tokenExpiresAt) : null,
        coexistence: {
          onboardingType: waba.coexistence.onboardingType,
          verifiedOnboardingType: waba.coexistence.verifiedOnboardingType,
          status: waba.coexistence.status,
          historyDeadlineAt: isoTime(waba.coexistence.deadlineAt),
        },
        readiness: waba.readiness,
        capabilities: {
          receive: { status: waba.capabilities.receive.status, verifiedAt: isoTime(waba.capabilities.receive.verifiedAt) },
          send: { ...waba.capabilities.send, changedAt: isoTime(waba.capabilities.send.changedAt) },
          import: waba.capabilities.import,
        },
        ...wabaGuidance(waba, actor, deps),
      }));
    if (rows.length === 0) {
      return { wabas: [], detail: `None of the workspace's ${wabas.length} WhatsApp Business accounts matches the filter.`, nextTool: null };
    }
    const live = rows.filter((row) => row.status === "active").reduce((sum, row) => sum + row.phones.length, 0);
    const waiting = rows.find((row) => row.nextTool !== null);
    return {
      wabas: rows,
      detail: `${live} live ${live === 1 ? "number" : "numbers"} on ${rows.length} WhatsApp Business ${rows.length === 1 ? "account" : "accounts"}.${
        waiting ? " At least one needs attention: see its detail." : ""
      }`,
      nextTool: waiting?.nextTool ?? null,
    };
  },
});

export const numberRecheck = defineTool({
  name: "number_recheck",
  action: "configure",
  stepUp: false,
  title: "Re-check a WhatsApp number's setup",
  description: [
    "Re-runs Eccos's setup of one WABA now: its Meta webhook subscription and the phone numbers added in WhatsApp Manager. Use it when",
    "numbers_list shows the WABA pending, failed or without a number; Eccos also retries on its own every few minutes. Safe to repeat.",
  ].join(" "),
  inputSchema: z.object({ wabaId: wabaIdInput }),
  outputSchema: z.object({
    wabaId: z.string(),
    status: provisioningStatus,
    recheckRan: z.boolean(),
    provisioningError: z.string().nullable().describe("A technical note for Eccos support; act on detail instead."),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  audit: (input, output) => ({ wabaId: output?.wabaId ?? input.wabaId ?? null }),
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("configure");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    // The console offers Re-check only where it can change something (numbers-table.tsx).
    if (waba.status === "active" && waba.phones.length > 0) {
      return {
        wabaId: waba.wabaId,
        status: waba.status,
        recheckRan: false,
        provisioningError: null,
        detail: `WABA ${waba.wabaId} is already active with its numbers, so there is nothing to re-check.`,
        nextTool: null,
      };
    }
    const result = await gateway.reconcileWaba(waba.wabaId, actor.accountId);
    if (!result.ok) {
      throw new ToolError(
        `Eccos could not re-check WABA ${waba.wabaId} just now (${result.error}). It keeps retrying on its own; call number_recheck again in a few minutes, and if it keeps failing the person should contact Eccos support.`,
        "recheck_failed",
      );
    }
    const next = {
      active: [`WABA ${waba.wabaId} is active.`, "Call numbers_list to see its numbers."],
      pending: ["Meta has not confirmed the webhook subscription yet. Eccos keeps retrying on its own.", "Call numbers_list in a few minutes."],
      failed: ["This number could not be connected.", "Call numbers_list for what to do next."],
      disconnected: ["Meta still does not let Eccos use this account.", "Call numbers_list for what to do next."],
    }[result.status] as [string, string];
    return {
      wabaId: waba.wabaId,
      status: result.status,
      recheckRan: true,
      provisioningError: result.error,
      ...offer(deps, actor, next[0], { tool: "numbers_list", call: next[1] }),
    };
  },
});

/** What each `GET /v1/wabas/{wabaId}/health` reason means, for an agent. */
const HEALTH_DETAIL: Record<WabaHealthReason | "healthy", string> = {
  healthy: "Healthy: events reach the webhook target and sends go through.",
  circuit_open: "Unhealthy: the webhook target kept failing, so Eccos paused forwarding and retries soon. Check that it answers 2xx.",
  batch_failed: "Unhealthy: an event batch could not be forwarded in the last 24 hours; lastForward says how. Check that the webhook target answers 2xx.",
  forwarding_delayed: "Degraded: event batches are waiting on retries to the webhook target.",
  sends_failing: "Degraded: several sends failed in the last hour for a transport or Meta-side reason.",
  setting_up: "Degraded: the number is still being set up or handed over.",
  // number_health_get reads this reason only for a disconnected WABA; a failed one is refused before it.
  not_connected: "Unhealthy: this WABA is disconnected, so Eccos can no longer send from it; messages Meta still delivers keep arriving.",
  account_suspended: "Unhealthy: Eccos suspended this workspace: nothing is sent, and events are kept, not forwarded. The person should contact Eccos support.",
  forwarding_held: "Unhealthy: the workspace is paused or closed for billing, so events are kept, not forwarded, until it is resumed.",
  bulk_paused:
    "Degraded: broadcasts and scheduled sends are paused (bulkPause): quality_red while Meta rates a number RED, meta_368 after Meta restricted the account, until Eccos lifts it. Messages to one person still go out.",
  no_target: "Degraded: no webhook is set, so events are stored but not forwarded. A workspace owner or admin sets one on the console's Webhooks screen.",
};

const counter = z.record(z.string(), z.number());

const FORWARDING_FAILING: string[] = ["circuit_open", "batch_failed", "forwarding_delayed"] satisfies WabaHealthReason[];

export const numberHealthGet = defineTool({
  name: "number_health_get",
  action: "view",
  stepUp: false,
  title: "Get a WhatsApp number's health and counters",
  description: [
    "Returns the health (healthy, degraded or unhealthy) of one active or disconnected WABA and why: where its events go, the last forward,",
    "events held, whether it may send, a bulk pause and each number's Meta quality rating and limit, plus its inbound, outbound and forward",
    "counters. Use it to confirm a number works after setup, or to see why events are not arriving. For a pending or failed WABA, use numbers_list.",
  ].join(" "),
  inputSchema: z.object({ wabaId: wabaIdInput }),
  outputSchema: z.object({
    wabaId: z.string(),
    health: z.enum(["healthy", "degraded", "unhealthy"]),
    reason: z.string().nullable(),
    target: z.enum(["waba", "account"]).nullable().describe("Whose webhook receives its events: the WABA's own or the account's."),
    lastForward: z
      .object({
        status: z.string(),
        ok: z.boolean(),
        queuedAt: z.string(),
        finishedAt: z.string().nullable(),
        httpStatus: z.number().nullable(),
        error: z.enum(["http_error", "timeout", "unreachable"]).nullable(),
      })
      .nullable(),
    held: z.number().describe("Events kept, not forwarded."),
    sendState: z.enum(["unverified", "verified", "blocked"]),
    blockCode: z.string().nullable(),
    bulkPause: z.object({ reason: z.enum(["quality_red", "meta_368"]), at: z.string() }).nullable(),
    quality: z
      .array(z.object({ phoneNumberId: z.string(), rating: z.string().nullable(), limit: z.string().nullable(), updatedAt: z.string() }))
      .nullable(),
    phoneNumberId: z.string().nullable(),
    displayPhoneNumber: z.string().nullable(),
    connectedAt: z.string().nullable(),
    counts: z.object({ inbound: z.number(), inboundByType: counter, outbound: counter, deliveries: counter }),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("view");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    // A disconnected WABA was active and still receives what Meta delivers, so it has counters.
    if (waba.status !== "active" && waba.status !== "disconnected") {
      throw new ToolError(
        offer(deps, actor, `WABA ${waba.wabaId} is ${waba.status}, not active, so it has no health yet.`, {
          tool: "numbers_list",
          call: "Call numbers_list to see why and what to do.",
        }).detail,
      );
    }
    const [status, health] = await Promise.all([
      gateway.getStatus(waba.wabaId, actor.accountId),
      gateway.getWabaHealth(waba.wabaId, actor.accountId),
    ]);
    if (!health) throw new Error("the WABA's health could not be read");
    const { lastForward, bulkPause, quality } = health;
    const fact = HEALTH_DETAIL[health.reason ?? "healthy"];
    const follow = waba.status === "disconnected" || health.reason === "setting_up" || health.reason === "not_connected";
    return {
      wabaId: waba.wabaId,
      health: health.health,
      reason: health.reason,
      target: health.target,
      lastForward: lastForward && {
        ...lastForward,
        queuedAt: new Date(lastForward.queuedAt).toISOString(),
        finishedAt: isoTime(lastForward.finishedAt),
      },
      held: health.held,
      sendState: health.sendState,
      blockCode: health.blockCode,
      bulkPause: bulkPause && { reason: bulkPause.reason, at: new Date(bulkPause.at).toISOString() },
      quality: quality ? quality.map((phone) => ({ ...phone, updatedAt: new Date(phone.updatedAt).toISOString() })) : null,
      phoneNumberId: status.connection.phoneNumberId,
      displayPhoneNumber: status.connection.displayPhone,
      connectedAt: status.connection.connectedAt,
      counts: {
        inbound: status.counts.inbound,
        inboundByType: status.counts.inboundByType ?? {},
        outbound: status.counts.outbound,
        deliveries: status.counts.deliveries,
      },
      ...(follow
        ? offer(deps, actor, fact, { tool: "numbers_list", call: "Call numbers_list for what to do." })
        : FORWARDING_FAILING.includes(health.reason ?? "")
          ? offer(deps, actor, fact, { tool: "deliveries_list", call: "Call deliveries_list with status failed to see each failed forward." })
          : health.reason === "sends_failing"
            ? offer(deps, actor, fact, { tool: "messages_list", call: "Call messages_list with direction outbound and status failed to see Meta's errors." })
            : { detail: fact, nextTool: null }),
    };
  },
});

export const numberReferenceSet = defineTool({
  name: "number_reference_set",
  action: "configure",
  stepUp: false,
  title: "Tag a WhatsApp Business account with your reference",
  description: [
    "Stores the platform's own id for one WABA, such as its customer on the platform. A reference is set once: the same one again changes",
    "nothing, and a WABA that has another keeps it (the call fails and says which). A connect session sets it on its own.",
  ].join(" "),
  inputSchema: z.object({
    wabaId: wabaIdInput,
    reference: z.string().describe("1 to 128 printable ASCII characters; spaces around it are trimmed."),
  }),
  outputSchema: z.object({ wabaId: z.string(), reference: z.string(), detail: z.string(), nextTool: z.string().nullable() }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  audit: (input, output) => ({ wabaId: output?.wabaId ?? input.wabaId ?? null }),
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("configure");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    const result = await gateway.setWabaReference(waba.wabaId, input.reference, actor.accountId);
    if (result.ok) {
      const reference = result.waba.reference ?? "";
      return { wabaId: waba.wabaId, reference, detail: `WABA ${waba.wabaId} carries reference ${reference}.`, nextTool: null };
    }
    switch (result.code) {
      case "reference_conflict":
        throw new ToolError(
          `WABA ${waba.wabaId} already has another reference${waba.reference ? ` (${waba.reference})` : ""}. A reference is set once and Eccos does not change it.`,
          result.code,
        );
      case "invalid_reference":
        throw new ToolError("The reference must be 1 to 128 printable ASCII characters. Call number_reference_set again with a valid one.", result.code);
      case "not_found":
        throw new ToolError(
          offer(deps, actor, "That WABA is no longer connected to this workspace.", { tool: "numbers_list", call: "Call numbers_list to see its WABAs." }).detail,
          result.code,
        );
    }
  },
});
