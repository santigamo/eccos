import { CheckIcon, CircleIcon, MinusIcon, XIcon } from "lucide-react";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import { type CapabilityMark, capabilityMarks } from "../../lib/capabilities";
import { cn } from "@/lib/utils";
import { useMessages } from "../../i18n/context";
import { capabilities } from "../../messages/capabilities";

const ICON = { yes: CheckIcon, open: CircleIcon, no: XIcon, none: MinusIcon };

function inkOf({ mark, tone }: CapabilityMark): string {
  if (tone === "destructive") return "text-destructive-foreground";
  if (tone === "warning") return "text-warning-foreground";
  return mark === "yes" ? "text-foreground" : "text-muted-foreground";
}

/** Receive · Send · History: what this number has proven, one mark each. */
export function CapabilityLine({ waba }: { waba: Pick<AccountWabaResource, "status" | "readiness" | "capabilities"> }) {
  const m = useMessages(capabilities);
  return (
    <ul className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0 text-sm whitespace-nowrap">
      {capabilityMarks(waba, m).map((item) => {
        const Icon = ICON[item.mark];
        return (
          <li key={item.label} className={cn("inline-flex items-center gap-1.5", inkOf(item))}>
            <Icon aria-hidden="true" strokeWidth={2.5} className={cn("size-3", item.mark === "yes" && "text-ink")} />
            {item.label}
            {item.mark === "none" ? null : <span className="sr-only">: {m.marks.words[item.mark]}</span>}
          </li>
        );
      })}
    </ul>
  );
}
