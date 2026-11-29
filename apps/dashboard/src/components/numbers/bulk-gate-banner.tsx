import { Link } from "@tanstack/react-router";
import type { AccountWabaResource } from "@eccos/gateway-contract";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { bulkBanner, bulkRefusal } from "../../lib/capabilities";
import { useMessages } from "../../i18n/context";
import { capabilities } from "../../messages/capabilities";

/** Above Broadcasts and Scheduled while the number may not send in bulk; the way to fix it is on /numbers. */
export function BulkGateBanner({ waba, what }: { waba: AccountWabaResource | null; what: "broadcast" | "scheduled" }) {
  const m = useMessages(capabilities);
  const refusal = bulkRefusal(waba);
  const phone = waba?.phones[0];
  if (!refusal || !waba || !phone) return null;
  const copy = bulkBanner(refusal, what, waba.capabilities.send.blockCode, m);
  return (
    <div
      className={cn(
        "mb-6 flex flex-col gap-3 border-l-2 bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between",
        refusal === "send_blocked" ? "border-l-destructive" : "border-l-warning",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="m-0 text-sm font-semibold text-foreground">{copy.title}</p>
        <p className="m-0 text-sm text-pretty text-muted-foreground">
          <span className="font-mono text-xs text-foreground">{phone.displayPhoneNumber}</span> · {copy.line}
        </p>
      </div>
      <Link
        to="/numbers"
        search={{ wabaId: waba.wabaId, test: phone.phoneNumberId }}
        className={cn(buttonVariants(), "shrink-0")}
      >
        {copy.action}
      </Link>
    </div>
  );
}
