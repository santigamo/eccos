import type { ConnectPath } from "../../lib/embedded-signup";
import { useConnectCopy } from "./copy";

/** The ways out inside Meta's window that Meta itself shows small: told while the window is open. */
export function StuckAid({ path }: { path: ConnectPath }) {
  const { live: t } = useConnectCopy();
  const items = path === "business-app" ? [t.stuckItems.qr, t.stuckItems.greyed, t.stuckItems.error] : [t.stuckItems.greyed, t.stuckItems.error];
  return (
    <details className="group border border-(--line-strong) bg-(--ghost-fill)">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-(--ghost-fill-hover) focus-visible:ring-1 focus-visible:ring-ring/50 focus-visible:outline-none">
        {t.stuck}
      </summary>
      <ul className="m-0 flex list-none flex-col gap-3 border-t border-border px-4 py-3.5">
        {items.map((item) => (
          <li key={item.title} className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-foreground">{item.title}</span>
            <span className="text-[13px] leading-4.5 text-muted-foreground">{item.body}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
