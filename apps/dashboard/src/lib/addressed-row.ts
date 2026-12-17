import { useEffect, useState } from "react";

import type { Result } from "../server/gateway";
import { loaderFailure } from "./failure";

/**
 * The row a log's URL opens in its sheet (`?message=`, `?event=`): from the page when it is there,
 * else read on its own, so a link into an older row opens it wherever it sits. `undefined` while
 * that read is in flight; `data: null` when the account has no such row.
 */
export function useAddressedRow<T extends { id: number }>(
  id: number | undefined,
  rows: T[],
  read: (id: number) => Promise<Result<T[]>>,
): Result<T | null> | undefined {
  const onPage = id === undefined ? undefined : rows.find((row) => row.id === id);
  const [fetched, setFetched] = useState<{ id: number; result: Result<T | null> } | null>(null);
  // Read again whenever the page reloads (Live, a retry), so an off-page row stays as fresh as the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `read` is a new closure every render
  useEffect(() => {
    if (id === undefined || onPage) return;
    // Past the last safe id there is no row, and no cursor to read it by.
    if (!Number.isSafeInteger(id + 1)) {
      setFetched({ id, result: { ok: true, data: null } });
      return;
    }
    let current = true;
    read(id)
      .then((result): Result<T | null> => (result.ok ? { ok: true, data: result.data.find((row) => row.id === id) ?? null } : result))
      .catch(loaderFailure)
      .then((result) => {
        if (current) setFetched({ id, result });
      });
    return () => {
      current = false;
    };
  }, [id, rows]);
  if (onPage) return { ok: true, data: onPage };
  return fetched && fetched.id === id ? fetched.result : undefined;
}
