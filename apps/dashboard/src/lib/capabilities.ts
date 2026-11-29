import type { AccountWabaResource, BulkSendRefusal } from "@eccos/gateway-contract";
import type { StatusTone as Tone } from "../ui";
import type { SendOutcome } from "./setup-test";

/** How the console reads a number's capabilities (docs/operations.md, "Number capabilities"). Pure. */

type Waba = Pick<AccountWabaResource, "status" | "readiness" | "capabilities">;

export const BILLING_GUIDE = "https://docs.eccos.chat/connect-troubleshooting#sending-fails-with-10-or-2593184";
export const META_BILLING = "https://business.facebook.com/billing_hub/accounts";

export const BLOCK_CODES: ReadonlySet<string> = new Set(["10", "2593184", "131042", "131031", "368"]);

export type BlockKind = "credit_line" | "payment" | "restricted";

export function blockKind(code: string | null): BlockKind {
  if (code === "131042") return "payment";
  if (code === "131031" || code === "368") return "restricted";
  return "credit_line";
}

/** One line per kind, for the Numbers row and the banners. */
const BLOCK_LINE: Record<BlockKind, string> = {
  credit_line: "A previous provider's credit line is still attached in Meta.",
  payment: "Meta found a problem with this account's payment method.",
  restricted: "Meta restricted this WhatsApp account.",
};

export function blockLine(code: string | null): string {
  return `${BLOCK_LINE[blockKind(code)]}${code ? ` (#${code})` : ""}`;
}

/** The blocked result: what Meta says, and how to fix it there. */
export function blockFix(code: string | null): { title: string; line: string; steps: string[]; link: { href: string; label: string } } {
  switch (blockKind(code)) {
    case "payment":
      return {
        title: "Meta won't charge this account",
        line: BLOCK_LINE.payment,
        steps: [
          "Business Settings → Billing and payments → Accounts → your WhatsApp account",
          "Payment methods → add a valid card, or fix the one that failed",
        ],
        link: { href: META_BILLING, label: "Open Meta billing" },
      };
    case "restricted":
      return {
        title: "Meta restricted this number",
        line: BLOCK_LINE.restricted,
        steps: ["WhatsApp Manager → Account quality", "Read the restriction, and request a review if it is wrong"],
        link: { href: "https://business.facebook.com/wa/manage/", label: "Open WhatsApp Manager" },
      };
    case "credit_line":
      return {
        title: "Meta won't let this number send yet",
        line: BLOCK_LINE.credit_line,
        steps: [
          "Business Settings → Billing and payments → Accounts → your WhatsApp account",
          "Payment methods → Set as default on your card",
          "If the old provider's line isn't shown as removed, ask them to revoke it",
        ],
        link: { href: META_BILLING, label: "Open Meta billing" },
      };
  }
}

export const SUSPECT_LINE = "Meta refused the history import (#10). Test sending before relying on it.";

export type ReadinessTag = { label: string; tone?: Tone; line: string | null };

/** The status tag and its one line. Pending, failed and disconnected keep their own words. */
export function readinessTag(waba: Waba): ReadinessTag {
  const { send } = waba.capabilities;
  switch (waba.readiness) {
    case "ready":
      return { label: "active", line: null };
    case "send_unverified":
      return send.suspect
        ? { label: "sending not verified", tone: "warning", line: SUSPECT_LINE }
        : { label: "sending not verified", tone: "neutral", line: null };
    case "send_blocked":
      return { label: "send blocked", tone: "destructive", line: blockLine(send.blockCode) };
    default:
      return { label: waba.readiness, line: null };
  }
}

export type CapabilityMark = { label: string; mark: "yes" | "no" | "open" | "none"; tone?: Tone };

/** Receive · Send · History, as one line. */
export function capabilityMarks(waba: Waba): CapabilityMark[] {
  const { receive, send } = waba.capabilities;
  const sendMark: CapabilityMark =
    send.status === "verified"
      ? { label: "Send", mark: "yes" }
      : send.status === "blocked"
        ? { label: "Send", mark: "no", tone: "destructive" }
        : { label: "Send", mark: "open", tone: send.suspect ? "warning" : undefined };
  return [
    { label: "Receive", mark: receive.status === "verified" ? "yes" : "open" },
    sendMark,
    HISTORY[waba.capabilities.import],
  ];
}

const HISTORY: Record<AccountWabaResource["capabilities"]["import"], CapabilityMark> = {
  imported: { label: "History", mark: "yes" },
  partial: { label: "History partly imported", mark: "yes" },
  pending: { label: "History", mark: "open" },
  not_imported: { label: "History not imported", mark: "none" },
  not_applicable: { label: "No history to import", mark: "none" },
};

/** What the row offers next: nothing on a ready number, the test, or the fix. */
export function nextStep(waba: Waba): "test" | "fix" | null {
  if (waba.readiness === "send_unverified") return "test";
  if (waba.readiness === "send_blocked") return "fix";
  return null;
}

/** Why bulk sending is closed for this number; null on a verified one, or one not connected. */
export function bulkRefusal(waba: Waba | null | undefined): BulkSendRefusal | null {
  if (!waba || waba.status !== "active") return null;
  if (waba.capabilities.send.status === "blocked") return "send_blocked";
  return waba.capabilities.send.status === "verified" ? null : "send_not_verified";
}

/** The reason beside a disabled New broadcast or Schedule a send, and in a 409's answer. */
export const BULK_REFUSAL_LINE: Record<BulkSendRefusal, string> = {
  send_not_verified: "Test sending first: this number hasn't delivered a message yet.",
  send_blocked: "Meta is refusing sends from this number. Fix it on Numbers.",
};

export function bulkBanner(refusal: BulkSendRefusal, what: "broadcast" | "scheduled", code: string | null) {
  return refusal === "send_blocked"
    ? { title: "Meta is refusing sends from this number", line: blockLine(code), action: "How to fix" }
    : {
        title: what === "broadcast" ? "Test sending before your first broadcast" : "Test sending before you schedule",
        line: "Single replies from the inbox and the API keep working.",
        action: "Test sending",
      };
}

/** A due scheduled send waiting on the number, beside its Held tag. */
export const HELD_LINE: Record<BulkSendRefusal, string> = {
  send_not_verified: "Goes out once sending is verified, or expires.",
  send_blocked: "Goes out once Meta lets this number send, or expires.",
};

/** How long Test sending waits for the coded message, then for Meta's receipt, before offering to try again. */
export const TEST_WAITS = { arrival: 10 * 60_000, delivery: 2 * 60_000 };
export type TestWaits = typeof TEST_WAITS;

/** What a wait that ran out says. Neither verifies nor blocks the number. */
export const STALLED_LINE = {
  arrival: "No message with the code has arrived yet.",
  delivery: "Meta hasn't confirmed delivery yet.",
};

/** The test's own message, so its reply never goes to a customer who happened to write. */
export function testMessage(random: () => number = Math.random): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const code = Array.from({ length: 4 }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
  return `Eccos test ${code}`;
}

/** Where the test ends: Meta delivered the reply, refused it for the number, or for another reason. */
export type CheckResult = { state: "waiting" } | { state: "verified" } | { state: "blocked"; code: string } | { state: "failed"; reason: string | null };

/** Only delivered or read verifies: `sent` means Meta accepted it, and it can still fail. */
export function checkResult(outcome: SendOutcome): CheckResult {
  if (outcome.state === "delivered") return { state: "verified" };
  if (outcome.state === "failed") {
    return outcome.code && BLOCK_CODES.has(outcome.code) ? { state: "blocked", code: outcome.code } : { state: "failed", reason: outcome.reason };
  }
  return { state: "waiting" };
}
