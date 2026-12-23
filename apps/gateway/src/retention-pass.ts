import { getControlPlaneStub } from "./control-plane-stub";
import { runBoundedPool } from "./gateway";
import { getGatewayStubForWaba } from "./gateway-stub";

// The cron's daily visit to each WABA, which wakes the ones that hold something overdue: an idle object runs
// no code until something calls it, so its retention would wait for the next webhook.

export const RETENTION_PASSES_SCHEMA =
  "CREATE TABLE IF NOT EXISTS retention_passes (waba_id TEXT PRIMARY KEY, next_at INTEGER NOT NULL);";
export const RETENTION_PASS_EVERY_MS = 24 * 60 * 60 * 1000;
const PASS_CONCURRENCY = 5;

export interface RetentionPass {
  wabaId: string;
  /** The workspace's window; null when it keeps conversations for ever, or when the data may not be its own. */
  conversationDays: number | null;
}

/** WABAs in any status, and removed ones in their grace period, longest due first. Claiming one sends
 * it behind the rest, so those that keep failing are tried again without blocking the others. */
export function claimRetentionPasses(sql: SqlStorage, limit: number, now = Date.now()): RetentionPass[] {
  const passes = sql
    .exec(
      `SELECT w.waba_id, w.days FROM (
         SELECT w.waba_id, CASE WHEN COALESCE(r.account_id, w.account_id) = w.account_id THEN a.conversation_retention_days END AS days
         FROM wabas w LEFT JOIN accounts a ON a.account_id = w.account_id LEFT JOIN waba_removals r ON r.waba_id = w.waba_id
         UNION ALL SELECT waba_id, NULL FROM waba_removals WHERE waba_id NOT IN (SELECT waba_id FROM wabas)
       ) w LEFT JOIN retention_passes p ON p.waba_id = w.waba_id
       WHERE COALESCE(p.next_at, 0) <= ? ORDER BY COALESCE(p.next_at, 0), w.waba_id LIMIT ?`,
      now,
      limit,
    )
    .toArray()
    .map((row) => ({ wabaId: row.waba_id as string, conversationDays: row.days as number | null }));
  sql.exec(
    "INSERT OR REPLACE INTO retention_passes (waba_id, next_at) SELECT value, ? FROM json_each(?)",
    now,
    JSON.stringify(passes.map(({ wabaId }) => wabaId)),
  );
  return passes;
}

/** Only rows still there: a WABA purged since its claim must not get one back. */
export function endRetentionPasses(sql: SqlStorage, wabaIds: string[], now = Date.now()): void {
  sql.exec(
    "UPDATE retention_passes SET next_at = ? WHERE waba_id IN (SELECT value FROM json_each(?))",
    now + RETENTION_PASS_EVERY_MS,
    JSON.stringify(wabaIds),
  );
}

export async function runRetentionPasses(env: Env, limit = 20): Promise<void> {
  const controlPlane = getControlPlaneStub(env);
  const visited: string[] = [];
  await runBoundedPool(await controlPlane.claimRetentionPasses(limit), PASS_CONCURRENCY, async ({ wabaId, conversationDays }) => {
    try {
      await getGatewayStubForWaba(env, wabaId).armRetention(conversationDays);
      visited.push(wabaId);
    } catch (error) {
      console.warn(JSON.stringify({ level: "warn", area: "retention", event: "pass-failed", wabaId, errorType: error instanceof Error ? error.name : "unknown" }));
    }
  });
  if (visited.length > 0) await controlPlane.endRetentionPasses(visited);
}
