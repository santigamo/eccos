/** Coexistence sync webhooks Meta sends once per number; captured raw because
 * they cannot be requested again. Matched by `field`, never by value shape:
 * history media also arrives as `history`, carrying `messages[]`. */
export const SYNC_FIELDS = new Set(["history", "smb_app_state_sync"]);

type Json = Record<string, unknown>;

/** What one WABA stores of a webhook: the sync fields it carries and the body cut down to them. */
export interface SyncCapture {
  fields: string[];
  body: string;
}

/** WABA id → its own entries of this webhook, with only their sync changes. Order and envelope
 * keys are kept; a WABA without sync changes is left out. */
export function syncCapturesByWaba(payload: unknown): Map<string, SyncCapture> {
  const entriesByWaba = new Map<string, Array<Json & { changes: Json[] }>>();
  const entries = (payload as { entry?: unknown } | null)?.entry;
  for (const entry of Array.isArray(entries) ? entries : []) {
    const { id, changes } = (entry ?? {}) as { id?: unknown; changes?: unknown };
    if (typeof id !== "string" || !Array.isArray(changes)) continue;
    const syncChanges = changes.filter((change) => SYNC_FIELDS.has(change?.field));
    if (syncChanges.length === 0) continue;
    const own = entriesByWaba.get(id) ?? [];
    own.push({ ...entry, changes: syncChanges });
    entriesByWaba.set(id, own);
  }
  return new Map(
    [...entriesByWaba].map(([id, own]) => [
      id,
      {
        fields: [...new Set(own.flatMap(({ changes }) => changes.map(({ field }) => field as string)))].sort(),
        body: JSON.stringify({ ...(payload as Json), entry: own }),
      },
    ]),
  );
}
