import { describe, expect, test } from "bun:test";
import type { InboundRow, OutboundRow, ScheduledSend } from "@eccos/gateway-contract";
import { SEND_BLOCK_CODE_LIST } from "@eccos/gateway-contract/closed-lists";
import { broadcastFailureCopy } from "../src/lib/broadcast-failure";
import {
  BULK_REFUSAL_LINE,
  HELD_LINE,
  SUSPECT_LINE,
  blockFix,
  bulkBanner,
  bulkRefusal,
  checkResult,
  readinessTag,
  testMessage,
} from "../src/lib/capabilities";
import { scheduleFailureCopy } from "../src/lib/schedule-draft";
import { scheduledOutcome } from "../src/lib/scheduled";
import { broadcastBlock } from "../src/lib/sends-paused";
import { codedArrival, refusedSendCode, replyOutcome } from "../src/lib/setup-test";
import type { DashboardStateResult } from "../src/server/gateway";
import { readinessOf } from "./helpers/capabilities";
import { LOCALES } from "../src/i18n/locales";
import { capabilities } from "../src/messages/capabilities";

const START = 1_000_000_000_000;

const waba = (send: Parameters<typeof readinessOf>[1] = {}, status: "active" | "pending" = "active") => ({
  status,
  ...readinessOf(status, send),
});

const outbound = (over: Partial<OutboundRow> = {}): OutboundRow => ({
  id: 1,
  transport_message_id: "wamid.1",
  recipient: "34600111222",
  phone_number_id: "200",
  request: "{}",
  status: "sent",
  error: null,
  created_at: START + 1_000,
  trail: [],
  ...over,
});

const event = (type: string, errorCode: string | null = null) => ({
  type,
  at: START + 5_000,
  errorCode,
  deliveryStatus: null,
  deliveryAttempts: null,
});

describe("the status tag reads readiness", () => {
  test("ready is the only Active; unverified is neutral unless suspect; blocked is red", () => {
    expect(readinessTag(waba())).toEqual({ label: "active", tone: "success", line: null });
    expect(readinessTag(waba({ status: "unverified" }))).toEqual({ label: "sending not verified", tone: "neutral", line: null });
    expect(readinessTag(waba({ status: "unverified", suspect: true }))).toEqual({
      label: "sending not verified",
      tone: "warning",
      line: SUSPECT_LINE,
    });
    expect(readinessTag(waba({ status: "blocked", blockCode: "10" }))).toMatchObject({ label: "send blocked", tone: "destructive" });
  });

  test("pending, failed and disconnected keep their own words and tones", () => {
    for (const status of ["pending", "failed", "disconnected"] as const) {
      expect(readinessTag({ status, ...readinessOf(status) })).toEqual({
        label: status,
        tone: status === "pending" ? "warning" : "destructive",
        line: null,
      });
    }
  });

  test("each blocking code gets its own fix", () => {
    expect(blockFix("10").steps).toEqual([
      "Business Settings → Billing and payments → Accounts → your WhatsApp account",
      "Payment methods → Set as default on your card",
      "If the old provider's line isn't shown as removed, ask them to revoke it",
    ]);
    expect(blockFix("2593184").title).toBe(blockFix("10").title);
    expect(blockFix("131042").title).toBe("Meta won't charge this account");
    expect(blockFix("131031").title).toBe("Meta restricted this number");
    expect(blockFix("368").title).toBe("Meta restricted this number");
  });

  test("a billing fix names the portfolio that owns the account, once Meta has said; a restriction never does", () => {
    const owner = { id: "900100200", name: "Example Group" };
    expect(blockFix("10", undefined, owner).owner).toBe(
      "Fix the billing in the portfolio Example Group (ID 900100200), the one that owns this WhatsApp account.",
    );
    expect(blockFix("131042", undefined, { ...owner, name: null }).owner).toBe(
      "Fix the billing in the portfolio with ID 900100200, the one that owns this WhatsApp account.",
    );
    expect(blockFix("10").owner).toBeNull();
    expect(blockFix("131031", undefined, owner).owner).toBeNull();
  });
});

describe("the test verifies on delivered, never on sent", () => {
  test("sent waits; delivered or read verifies; a blocking failure blocks; any other failure fails", () => {
    expect(checkResult(replyOutcome(outbound()))).toEqual({ state: "waiting" });
    expect(checkResult(replyOutcome(outbound({ trail: [event("sent")] })))).toEqual({ state: "waiting" });
    expect(checkResult(replyOutcome(outbound({ trail: [event("delivered")] })))).toEqual({ state: "verified" });
    expect(checkResult(replyOutcome(outbound({ trail: [event("read")] })))).toEqual({ state: "verified" });
    expect(checkResult(replyOutcome(outbound({ trail: [event("failed", "131042")] })))).toEqual({
      state: "blocked",
      code: "131042",
    });
    expect(checkResult(replyOutcome(outbound({ trail: [event("failed", "131047")] })))).toEqual({
      state: "failed",
      reason: "Outside the 24-hour window",
    });
  });

  test("every blocking code of the contract blocks; an unknown one only fails", () => {
    for (const code of SEND_BLOCK_CODE_LIST) {
      expect(checkResult(replyOutcome(outbound({ trail: [event("failed", code)] })))).toEqual({ state: "blocked", code });
    }
    expect(checkResult(replyOutcome(outbound({ trail: [event("failed", "999999")] })))).toMatchObject({ state: "failed" });
  });

  test("a send Meta refused at once is read back by its code", () => {
    const envelope = JSON.stringify({ error: { code: 10, message: "Application does not have permission" } });
    const refused = outbound({ transport_message_id: null, status: "failed", error: envelope });
    expect(refusedSendCode([refused], "+34 600 111 222", START)).toBe("10");
    expect(refusedSendCode([refused], "34699999999", START)).toBeNull();
    expect(refusedSendCode([outbound({ status: "failed", error: envelope })], "34600111222", START)).toBeNull();
  });

  test("only the test's own message, written to the tested phone, counts as arrived", () => {
    const message = testMessage(() => 0.5);
    expect(message).toMatch(/^Eccos test [A-Z2-9]{4}$/);
    const said = (text: string, from: string, phone = "200", over: Partial<InboundRow> = {}): InboundRow => ({
      id: 1,
      type: "message",
      transport_message_id: null,
      message_id: "wamid.in",
      phone_number_id: phone,
      payload: JSON.stringify({ from, text }),
      received_at: START + 1_000,
      delivery_status: "pending",
      delivery_attempts: 0,
      delivery_last_error: null,
      delivery_finished_at: null,
      ...over,
    });
    expect(codedArrival([said("Hola, ¿abrís mañana?", "34611000000")], "200", START, message)).toBeNull();
    // The same code written to another phone of the WABA: the reply would go from the wrong number.
    expect(codedArrival([said(message, "34699000000", "201")], "200", START, message)).toBeNull();
    expect(codedArrival([said(message, "34699000000", "200", { type: "status" })], "200", START, message)).toBeNull();
    expect(codedArrival([said("Hola", "34611000000"), said(message.toLowerCase(), "34699000000")], "200", START, message)).toEqual({
      waId: "34699000000",
      text: message.toLowerCase(),
      at: START + 1_000,
    });
    // Typed by hand: autocorrect may change the words, the code still counts; inside another word it does not.
    const code = message.split(" ").at(-1) ?? "";
    expect(codedArrival([said(`Ecos text ${code.toLowerCase()}`, "34699000000")], "200", START, message)?.waId).toBe("34699000000");
    expect(codedArrival([said(code, "34699000000")], "200", START, message)?.waId).toBe("34699000000");
    expect(codedArrival([said(`${code}X`, "34699000000")], "200", START, message)).toBeNull();
  });
});

describe("bulk sends wait for a verified number", () => {
  test("the gate opens only on verified, and says nothing for a number that is not connected", () => {
    expect(bulkRefusal(waba())).toBeNull();
    expect(bulkRefusal(waba({ status: "unverified" }))).toBe("send_not_verified");
    expect(bulkRefusal(waba({ status: "blocked", blockCode: "10" }))).toBe("send_blocked");
    expect(bulkRefusal(waba({ status: "unverified" }, "pending"))).toBeNull();
    expect(bulkRefusal(null)).toBeNull();
  });

  test("New broadcast is disabled with the reason for the page's number", () => {
    const root = (send: Parameters<typeof readinessOf>[1]) =>
      ({
        ok: true,
        data: {
          stage: "ready",
          canAdminister: true,
          canOperate: true,
          role: "owner",
          scope: {
            selectedWabaId: "W",
            resources: { account: { billingStatus: "active" }, keys: [], wabas: [{ wabaId: "W", phones: [], ...waba(send) }], phones: [] },
          },
        },
      }) as unknown as DashboardStateResult;
    expect(broadcastBlock(root({}))).toBeNull();
    expect(broadcastBlock(root({ status: "unverified" }))).toBe(BULK_REFUSAL_LINE.send_not_verified);
    expect(broadcastBlock(root({ status: "blocked" }))).toBe(BULK_REFUSAL_LINE.send_blocked);
    expect(broadcastBlock(root({ status: "unverified" }), "OTHER")).toBeNull();
  });

  test("the banner leads to Test sending, or to the fix", () => {
    expect(bulkBanner("send_not_verified", "broadcast", null)).toMatchObject({
      title: "Test sending before your first broadcast",
      action: "Test sending",
    });
    expect(bulkBanner("send_blocked", "scheduled", "131042")).toMatchObject({ action: "How to fix" });
  });

  test("a 409 from the gateway reads the same as the banner", () => {
    const context = { template: "offer", sender: "+34 600", maxRunning: 3 };
    for (const code of ["send_not_verified", "send_blocked"] as const) {
      expect(broadcastFailureCopy({ code, detail: null }, context)).toEqual({
        title: `${BULK_REFUSAL_LINE[code]} Nothing was sent.`,
        detail: null,
        actions: ["numbers"],
      });
      expect(scheduleFailureCopy({ code, detail: null }, "offer").detail).toBe(BULK_REFUSAL_LINE[code]);
    }
  });

  test("a held scheduled send says it is held, and why", () => {
    const row = { status: "pending", messageId: null, failureReason: null, error: null } as const;
    expect(scheduledOutcome({ ...row, heldReason: null })).toBeNull();
    expect(scheduledOutcome({ ...row, heldReason: "send_not_verified" } as Pick<ScheduledSend, "status" | "messageId" | "failureReason" | "error" | "heldReason">)).toEqual({
      kind: "held",
      reason: "send_not_verified",
    });
    expect(HELD_LINE.send_blocked).toBe("Goes out once Meta lets this number send, or expires.");
  });
});

describe("the copy stays glanceable", () => {
  const words = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  test.each(LOCALES)("titles are at most seven words and lines at most twelve, in %s", (locale) => {
    const m = capabilities[locale];
    const fixes = ["10", "131042", "368"].map((code) => blockFix(code, m));
    const banners = (["send_not_verified", "send_blocked"] as const).flatMap((r) => [bulkBanner(r, "broadcast", "10", m), bulkBanner(r, "scheduled", null, m)]);
    for (const { title } of [...fixes, ...banners]) expect({ title, words: words(title) <= 7 }).toEqual({ title, words: true });
    const lines = [m.suspect, ...Object.values(m.stalled), ...Object.values(m.bulkRefusal), ...Object.values(m.held), ...fixes.map((f) => f.line), ...banners.map((b) => b.line)];
    for (const line of lines) expect({ line, words: words(line) <= 12 }).toEqual({ line, words: true });
  });
});
