import { Link } from "@tanstack/react-router";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BILLING_GUIDE, blockFix, blockKind } from "../../lib/capabilities";
import { CopilotEntry } from "../copilot";
import { CapabilityLine } from "./capability-line";
import { useMessages } from "../../i18n/context";
import { capabilities } from "../../messages/capabilities";
import { testSending } from "../../messages/test-sending";

const KICKER = "m-0 text-[11px] font-semibold tracking-wider uppercase";
const TEXT_ACTION = "text-sm text-foreground underline underline-offset-4 hover:text-ink";

function Head({
  kicker,
  ink,
  rail,
  title,
  line,
  code,
}: { kicker: string; ink: string; rail: string; title: string; line: string; code?: string | null }) {
  const m = useMessages(testSending);
  return (
    <div className={cn("flex flex-col gap-2 border-l-2 pl-5", rail)}>
      <p className={cn(KICKER, ink)}>{kicker}</p>
      <h3 className="m-0 text-lg leading-6 font-semibold tracking-[-0.01em] text-foreground">{title}</h3>
      <p className="m-0 text-sm text-pretty text-muted-foreground">{line}</p>
      {code ? <p className="m-0 font-mono text-xs text-muted-foreground">{m.blocked.metaError(code)}</p> : null}
    </div>
  );
}

/** Meta delivered the reply: the number has proven both directions. */
export function VerifiedResult({
  waba,
  onDone,
}: {
  waba: Pick<AccountWabaResource, "wabaId" | "status" | "readiness" | "capabilities">;
  onDone: () => void;
}) {
  const { verified: m } = useMessages(testSending);
  const proven = {
    ...waba,
    readiness: "ready" as const,
    capabilities: {
      ...waba.capabilities,
      receive: { status: "verified" as const, verifiedAt: waba.capabilities.receive.verifiedAt },
      send: { ...waba.capabilities.send, status: "verified" as const, blockCode: null, suspect: false },
    },
  };
  return (
    <div className="flex flex-col gap-5">
      <Head
        kicker={m.kicker}
        ink="text-ink"
        rail="border-l-(--mark)"
        title={m.title}
        line={m.line}
      />
      <div className="border-t border-(--line) pt-4">
        <CapabilityLine waba={proven} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Link to="/broadcasts/new" search={{ wabaId: waba.wabaId }} className={buttonVariants()}>
          {m.broadcast}
        </Link>
        <button type="button" className={TEXT_ACTION} onClick={onDone}>
          {m.done}
        </button>
      </div>
    </div>
  );
}

/** Meta refused the number itself: its code, how to fix it in Meta, and for billing the portfolio to fix it in. */
export function BlockedResult({
  code,
  owner,
  onRetest,
}: {
  code: string | null;
  owner?: AccountWabaResource["ownerBusiness"];
  onRetest: () => void;
}) {
  const { blocked: m } = useMessages(testSending);
  const fix = blockFix(code, useMessages(capabilities), owner);
  return (
    <div className="flex flex-col gap-5">
      <Head
        kicker={m.kicker}
        ink="text-destructive-foreground"
        rail="border-l-destructive"
        title={fix.title}
        line={fix.line}
        code={code}
      />
      <div className="flex flex-col gap-2 border-t border-(--line) pt-4">
        <p className="m-0 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{m.fixInMeta}</p>
        <ol className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-foreground">
          {fix.steps.map((step, i) => (
            <li key={step}>
              {i + 1} · {step}
            </li>
          ))}
        </ol>
        {fix.owner ? <p className="m-0 text-sm text-pretty text-muted-foreground">{fix.owner}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="button" onClick={onRetest}>
          {m.retest}
        </Button>
        <a href={fix.link.href} target="_blank" rel="noreferrer" className={TEXT_ACTION}>
          {fix.link.label} ↗
        </a>
        {blockKind(code) === "credit_line" ? (
          <a href={BILLING_GUIDE} target="_blank" rel="noreferrer" className={TEXT_ACTION}>
            {m.guide} ↗
          </a>
        ) : null}
        <CopilotEntry className={TEXT_ACTION} />
      </div>
    </div>
  );
}
