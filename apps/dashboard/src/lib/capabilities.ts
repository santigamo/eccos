import type { AccountWabaResource, BulkSendRefusal, OwnerBusiness } from "@eccos/gateway-contract";
import { SEND_BLOCK_CODE_LIST } from "@eccos/gateway-contract/closed-lists";
import type { StatusTone as Tone } from "../ui";
import type { SendOutcome } from "./setup-test";
import { type CapabilityCopy, en } from "../messages/capabilities/en";

/** How the console reads a number's capabilities (docs/operations.md, "Number capabilities"). Pure. */

type Waba = Pick<AccountWabaResource, "status" | "readiness" | "capabilities">;

export const BILLING_GUIDE = "https://docs.eccos.chat/connect-troubleshooting#sending-fails-with-10-or-2593184";
export const META_BILLING = "https://business.facebook.com/billing_hub/accounts";

export const BLOCK_CODES: ReadonlySet<string> = new Set(SEND_BLOCK_CODE_LIST);

export type BlockKind = "credit_line" | "payment" | "restricted";

export function blockKind(code: string | null): BlockKind {
  if (code === "131042") return "payment";
  if (code === "131031" || code === "368") return "restricted";
  return "credit_line";
}

/** One line per kind, for the Numbers row and the banners. */
export function blockLine(code: string | null, m: CapabilityCopy = en): string {
  return `${m.blockLine[blockKind(code)]}${code ? ` (#${code})` : ""}`;
}

const FIX_LINK: Record<BlockKind, string> = {
  payment: META_BILLING,
  restricted: "https://business.facebook.com/wa/manage/",
  credit_line: META_BILLING,
};

/** The portfolio a billing fix is made in, by name only: no Meta link guesses its id. Null while Meta has not said. */
export function ownerLine(owner: OwnerBusiness | null | undefined, m: CapabilityCopy = en): string | null {
  return owner ? m.owner(owner.name, owner.id) : null;
}

/** The blocked result: what Meta says, how to fix it there, and for billing the portfolio to do it in. */
export function blockFix(
  code: string | null,
  m: CapabilityCopy = en,
  owner?: OwnerBusiness | null,
): { title: string; line: string; steps: string[]; owner: string | null; link: { href: string; label: string } } {
  const kind = blockKind(code);
  const fix = m.fix[kind];
  return {
    title: fix.title,
    line: m.blockLine[kind],
    steps: fix.steps,
    owner: kind === "restricted" ? null : ownerLine(owner, m),
    link: { href: FIX_LINK[kind], label: fix.link },
  };
}

export const SUSPECT_LINE = en.suspect;

export type ReadinessTag = { label: string; tone?: Tone; line: string | null };

/** The status tag and its one line, with its tone: the label is translated, so the tone cannot be read off it. */
export function readinessTag(waba: Waba, m: CapabilityCopy = en): ReadinessTag {
  const { send } = waba.capabilities;
  const label = m.tags[waba.readiness];
  switch (waba.readiness) {
    case "ready":
      return { label, tone: "success", line: null };
    case "send_unverified":
      return send.suspect ? { label, tone: "warning", line: m.suspect } : { label, tone: "neutral", line: null };
    case "send_blocked":
      return { label, tone: "destructive", line: blockLine(send.blockCode, m) };
    case "pending":
      return { label, tone: "warning", line: null };
    default:
      return { label, tone: "destructive", line: null };
  }
}

export type CapabilityMark = { label: string; mark: "yes" | "no" | "open" | "none"; tone?: Tone };

/** Receive · Send · History, as one line. */
export function capabilityMarks(waba: Waba, m: CapabilityCopy = en): CapabilityMark[] {
  const { receive, send } = waba.capabilities;
  const label = m.marks.send;
  const sendMark: CapabilityMark =
    send.status === "verified"
      ? { label, mark: "yes" }
      : send.status === "blocked"
        ? { label, mark: "no", tone: "destructive" }
        : { label, mark: "open", tone: send.suspect ? "warning" : undefined };
  const history = waba.capabilities.import;
  return [
    { label: m.marks.receive, mark: receive.status === "verified" ? "yes" : "open" },
    sendMark,
    { label: m.marks.history[history], mark: HISTORY_MARK[history] },
  ];
}

const HISTORY_MARK: Record<AccountWabaResource["capabilities"]["import"], CapabilityMark["mark"]> = {
  imported: "yes",
  partial: "yes",
  pending: "open",
  not_imported: "none",
  not_applicable: "none",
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
export const BULK_REFUSAL_LINE: Record<BulkSendRefusal, string> = en.bulkRefusal;

export function bulkBanner(refusal: BulkSendRefusal, what: "broadcast" | "scheduled", code: string | null, m: CapabilityCopy = en) {
  const b = m.bulkBanner;
  return refusal === "send_blocked"
    ? { title: b.blockedTitle, line: blockLine(code, m), action: b.howToFix }
    : { title: what === "broadcast" ? b.broadcastTitle : b.scheduledTitle, line: b.line, action: b.testSending };
}

/** A due scheduled send waiting on the number, beside its Held tag. */
export const HELD_LINE: Record<BulkSendRefusal, string> = en.held;

/** How long Test sending waits for the coded message, then for Meta's receipt, before offering to try again. */
export const TEST_WAITS = { arrival: 10 * 60_000, delivery: 2 * 60_000 };
export type TestWaits = typeof TEST_WAITS;

/** What a wait that ran out says. Neither verifies nor blocks the number. */
export const STALLED_LINE = en.stalled;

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
