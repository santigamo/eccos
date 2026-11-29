import { encode } from "uqr";
import { cn } from "@/lib/utils";

/**
 * Black on white in both themes: a phone camera needs the contrast, so this
 * depicts the code rather than wearing the console's palette.
 */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { data, size } = encode(value, { border: 2 });
  const path = data
    .flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={cn("size-44 shrink-0 bg-white text-black", className)}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
