import { Link } from "@tanstack/react-router";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BILLING_GUIDE, blockFix, blockKind } from "../../lib/capabilities";
import { CapabilityLine } from "./capability-line";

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
  return (
    <div className={cn("flex flex-col gap-2 border-l-2 pl-5", rail)}>
      <p className={cn(KICKER, ink)}>{kicker}</p>
      <h3 className="m-0 text-lg leading-6 font-semibold tracking-[-0.01em] text-foreground">{title}</h3>
      <p className="m-0 text-sm text-pretty text-muted-foreground">{line}</p>
      {code ? <p className="m-0 font-mono text-xs text-muted-foreground">Meta error {code}</p> : null}
    </div>
  );
}

/** Meta delivered the reply: the number has proven both directions. */
export function VerifiedResult({
  waba,
  canBroadcast,
  onDone,
}: {
  waba: Pick<AccountWabaResource, "wabaId" | "status" | "readiness" | "capabilities">;
  canBroadcast: boolean;
  onDone: () => void;
}) {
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
        kicker="Sending verified"
        ink="text-ink"
        rail="border-l-(--mark)"
        title="Your number can send and receive"
        line="Meta delivered the reply. Broadcasts and scheduled sends are on."
      />
      <div className="border-t border-(--line) pt-4">
        <CapabilityLine waba={proven} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {canBroadcast ? (
          <Link to="/broadcasts/new" search={{ wabaId: waba.wabaId }} className={buttonVariants()}>
            Create a broadcast
          </Link>
        ) : null}
        <button type="button" className={TEXT_ACTION} onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

/** Meta refused the number itself: its code, and how to fix it in Meta. */
export function BlockedResult({ code, onRetest }: { code: string | null; onRetest: () => void }) {
  const fix = blockFix(code);
  return (
    <div className="flex flex-col gap-5">
      <Head
        kicker="Send blocked"
        ink="text-destructive-foreground"
        rail="border-l-destructive"
        title={fix.title}
        line={fix.line}
        code={code}
      />
      <div className="flex flex-col gap-2 border-t border-(--line) pt-4">
        <p className="m-0 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Fix it in Meta</p>
        <ol className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-foreground">
          {fix.steps.map((step, i) => (
            <li key={step}>
              {i + 1} · {step}
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="button" onClick={onRetest}>
          I fixed it, test again
        </Button>
        <a href={fix.link.href} target="_blank" rel="noreferrer" className={TEXT_ACTION}>
          {fix.link.label} ↗
        </a>
        {blockKind(code) === "credit_line" ? (
          <a href={BILLING_GUIDE} target="_blank" rel="noreferrer" className={TEXT_ACTION}>
            Guide ↗
          </a>
        ) : null}
      </div>
    </div>
  );
}
