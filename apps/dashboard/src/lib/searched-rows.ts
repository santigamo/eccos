import { useEffect, useState } from "react";

import type { Result } from "../server/gateway";
import { loaderFailure } from "./failure";

/** What a searched log shows before its first read lands: a skeleton, never an empty result. */
export const NOTHING_YET: Result<never[]> = { ok: true, data: [] };

/**
 * A log narrowed by its number search, read on its own so typing never re-runs the route: a route
 * load slower than `defaultPendingMs` swaps the page, and the box being typed in, for its pending
 * view. Read again when `key` (the log's other filters and page) changes, and when `refreshed` (the
 * route's loader data) does, so Refresh and Live reach it. The last read stays on screen while the
 * next one loads; `result` is undefined until the first one lands.
 */
export function useSearchedRows<T>(
  to: string | undefined,
  key: string,
  refreshed: unknown,
  read: (to: string) => Promise<Result<T[]>>,
): { result?: Result<T[]>; loading: boolean } {
  const [done, setDone] = useState<{ to: string; key: string; result: Result<T[]> } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `read` is a new closure every render; `refreshed` is a trigger
  useEffect(() => {
    if (to === undefined) {
      setDone(null);
      return;
    }
    let current = true;
    read(to)
      .catch(loaderFailure)
      .then((result) => {
        if (current) setDone({ to, key, result });
      });
    return () => {
      current = false;
    };
  }, [to, key, refreshed]);
  if (to === undefined) return { loading: false };
  const current = done !== null && done.to === to && done.key === key;
  // Another query's rows stay on screen while this one loads; its failure does not.
  return { result: current || done?.result.ok ? done?.result : undefined, loading: !current };
}
