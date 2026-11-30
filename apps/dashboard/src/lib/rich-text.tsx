import type { ReactNode } from "react";

const STRONG = "font-semibold";
const CODE = "font-mono text-xs";

/**
 * A message's sentence with its two marks drawn: `**bold**` for a label the
 * reader clicks in another product, `code` for text that is typed or shown as is.
 * Messages are plain strings, so a translator moves the marks with the words.
 */
export function rich(text: string, classes: { strong?: string; code?: string } = {}): ReactNode {
  // The parts come from one split of a constant string: their order never changes, so the index is a stable key.
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, index) => {
    if (part.startsWith("**")) {
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <span key={index} className={classes.strong ?? STRONG}>
          {part.slice(2, -2)}
        </span>
      );
    }
    if (part.startsWith("`")) {
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <span key={index} className={classes.code ?? CODE}>
          {part.slice(1, -1)}
        </span>
      );
    }
    return part;
  });
}
