import type { ReactNode } from "react";
import { ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** A label as it appears on a screen: square, on the strong line. `strong` is the one to tap last. */
export function Chip({ children, strong = false, icon }: { children: ReactNode; strong?: boolean; icon?: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 border px-2.5 py-1 text-[13px] leading-4.5",
        strong ? "border-foreground bg-foreground font-semibold text-background" : "border-(--line-strong) text-foreground",
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/** Meta's or the app's labels in the order they are tapped, the last one strong. */
export function PathChips({ path }: { path: string[] }) {
  return (
    <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0">
      {path.map((label, i) => (
        <li key={label} className="flex items-center gap-1.5">
          {i > 0 ? <ChevronRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" /> : null}
          <Chip strong={i === path.length - 1}>{label}</Chip>
        </li>
      ))}
    </ol>
  );
}
