import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useMessages } from "../../i18n/context";
import { dismissHealthNotice, healthNoticeDismissed } from "../../lib/health-data";
import { healthData } from "../../messages/health-data";

/** Asks an owner of a workspace with a health number, until they answer in Settings or dismiss it. */
export function HealthDataNotice({ viewer, organizationId }: { viewer: string; organizationId: string }) {
  const m = useMessages(healthData);
  /** Hidden until this browser says whether it was dismissed, so it never flashes. */
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(!healthNoticeDismissed(viewer, organizationId)), [viewer, organizationId]);
  if (!shown) return null;
  return (
    <section
      aria-label={m.title}
      className="mb-4 flex flex-col gap-3 border-l-2 border-l-(--line-strong) bg-card px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="m-0 text-sm font-semibold text-foreground">{m.question}</p>
        <p className="m-0 max-w-prose text-sm text-pretty text-muted-foreground">
          {m.notice.reason} {m.notRegular}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:shrink-0">
        <Link to="/settings" hash="health-data" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {m.notice.action}
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={m.notice.dismiss}
          onClick={() => {
            dismissHealthNotice(viewer, organizationId);
            setShown(false);
          }}
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
    </section>
  );
}
