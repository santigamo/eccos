import type { StorageMode, StorageModeState } from "@eccos/gateway-contract";
import { getControlPlaneStub } from "./control-plane-stub";
import { getGatewayStubForWaba } from "./gateway-stub";
import { requireHealthWindow } from "./health-data";
import { type StorageStamp, storageOf } from "./relay-storage";
import { purgeRemovedWabas } from "./waba-purge";
import { WABA_RESTORING } from "./waba-restore";
import { PURGE_LEASE_MS } from "./waba-removals";

// Turning relay-only on and off. The control plane changes the mode and, in the same transaction,
// notes each WABA that has to purge what it stored before. The change makes the first attempt and
// the cron goes on until every WABA has confirmed. A newer change replaces what is left of an older one.

export const STORAGE_PURGES_SCHEMA = `CREATE TABLE IF NOT EXISTS storage_purges (
  waba_id    TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  revision   INTEGER NOT NULL,
  next_at    INTEGER NOT NULL
);`;

/** How long one run starts new batches; the next cron run goes on from there. */
const RUN_BUDGET_MS = 10_000;
const RUN_CONCURRENCY = 10;
/** Batches one run makes, up to three calls each: a Worker invocation has a limit of them, which the cron's other steps share. */
export const RUN_MAX_BATCHES = 100;

export interface StoragePurge {
  wabaId: string;
  storage: StorageStamp;
}

export interface StorageModeChange {
  storage: StorageStamp;
  wabaIds: string[];
  /** WABAs removed earlier whose grace period this ended. */
  removedWabas: number;
}

export function storageModeState(sql: SqlStorage, accountId: string): StorageModeState {
  const { mode } = storageOf(sql, accountId);
  const pending =
    mode === "relay" &&
    sql
      .exec(
        `SELECT 1 FROM storage_purges WHERE account_id = ?
         UNION ALL SELECT 1 FROM waba_removals WHERE account_id = ? LIMIT 1`,
        accountId,
        accountId,
      )
      .toArray().length > 0;
  return { mode, purge: pending ? "pending" : "done" };
}

/** Runs inside the caller's transaction. Null when the account is already in `mode`. */
export function changeStorageMode(sql: SqlStorage, accountId: string, mode: StorageMode, now = Date.now()): StorageModeChange | null {
  if (mode !== "full" && mode !== "relay") throw new Error("invalid storage mode");
  if (storageOf(sql, accountId).mode === mode) return null;
  if (mode === "full") requireHealthWindow(sql, accountId);
  const restoring = sql.exec("SELECT 1 FROM waba_restores JOIN wabas USING (waba_id) WHERE account_id = ?", accountId).toArray();
  if (restoring.length > 0) throw new Error(WABA_RESTORING);
  sql.exec("UPDATE accounts SET storage_mode = ?, storage_revision = storage_revision + 1 WHERE account_id = ?", mode, accountId);
  const storage = storageOf(sql, accountId);
  const wabaIds = sql
    .exec("SELECT waba_id FROM wabas WHERE account_id = ? ORDER BY waba_id", accountId)
    .toArray()
    .map((row) => String(row.waba_id));
  sql.exec("DELETE FROM storage_purges WHERE account_id = ?", accountId);
  if (mode === "full") return { storage, wabaIds, removedWabas: 0 };
  sql.exec(
    `INSERT OR REPLACE INTO storage_purges (waba_id, account_id, revision, next_at)
     SELECT waba_id, account_id, ?, ? FROM wabas WHERE account_id = ?`,
    storage.revision,
    now,
    accountId,
  );
  // One that another account has registered since is left to that account's claim, or to its removal (`recordRemoval`):
  // a purge would hold the registration back.
  const removed = sql
    .exec(
      `UPDATE waba_removals SET purge_at = ? WHERE account_id = ? AND purge_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM wabas w WHERE w.waba_id = waba_removals.waba_id) RETURNING waba_id`,
      now,
      accountId,
    )
    .toArray();
  return { storage, wabaIds, removedWabas: removed.length };
}

/** The purges due, those of one account or everyone's, each leased to this caller. */
export function claimStoragePurges(sql: SqlStorage, limit: number, accountId: string | null, now = Date.now()): StoragePurge[] {
  return sql
    .exec(
      `UPDATE storage_purges SET next_at = ? WHERE waba_id IN (
         SELECT waba_id FROM storage_purges WHERE next_at <= ? AND (? IS NULL OR account_id = ?) ORDER BY next_at LIMIT ?)
       RETURNING waba_id, account_id, revision`,
      now + PURGE_LEASE_MS,
      now,
      accountId,
      accountId,
      limit,
    )
    .toArray()
    .map((row) => ({
      wabaId: String(row.waba_id),
      storage: { accountId: String(row.account_id), mode: "relay", revision: Number(row.revision) },
    }));
}

/** Ends a purge, or makes it due again when it has more to do. One of an older change, or of an earlier owner's, settles nothing. */
export function settlePurge(sql: SqlStorage, wabaId: string, { accountId, revision }: StorageStamp, done: boolean, now = Date.now()): void {
  const purge = "WHERE waba_id = ? AND account_id = ? AND revision = ?";
  if (done) sql.exec(`DELETE FROM storage_purges ${purge}`, wabaId, accountId, revision);
  else sql.exec(`UPDATE storage_purges SET next_at = ? ${purge}`, now, wabaId, accountId, revision);
}

export function dropPurge(sql: SqlStorage, wabaId: string): void {
  sql.exec("DELETE FROM storage_purges WHERE waba_id = ?", wabaId);
}

async function purgeOnce(env: Env, { wabaId, storage }: StoragePurge): Promise<void> {
  const ids = { accountId: storage.accountId, wabaId, revision: storage.revision };
  try {
    const { state, counts } = await getGatewayStubForWaba(env, wabaId).purgeForRelay(storage);
    // `waiting` keeps its lease, so the cron tries again.
    if (state !== "waiting") await getControlPlaneStub(env).settleStoragePurge(wabaId, storage, state === "done");
    console.log(JSON.stringify({ event: "storage_purge", ...ids, state, counts }));
  } catch (error) {
    console.warn(JSON.stringify({ level: "warn", event: "storage_purge_failed", ...ids, errorType: error instanceof Error ? error.name : "unknown" }));
  }
}

/** The purges due, batch after batch until none is or the run's share is spent; the next one goes on. */
export async function runStoragePurges(env: Env, accountId: string | null = null): Promise<void> {
  const deadline = Date.now() + RUN_BUDGET_MS;
  for (let left = RUN_MAX_BATCHES; left > 0 && Date.now() < deadline; ) {
    const due = await getControlPlaneStub(env).claimStoragePurges(Math.min(RUN_CONCURRENCY, left), accountId);
    if (due.length === 0) return;
    left -= due.length;
    await Promise.all(due.map((purge) => purgeOnce(env, purge)));
  }
}

/** Changes the mode, then carries it to the account's WABAs. A purge that fails is left to the cron, not thrown. */
export async function setStorageMode(env: Env, accountId: string, mode: StorageMode): Promise<StorageModeState> {
  const controlPlane = getControlPlaneStub(env);
  const change = await controlPlane.changeStorageMode(accountId, mode);
  if (change) {
    const { storage, wabaIds, removedWabas } = change;
    console.log(
      JSON.stringify({ event: "storage_mode_changed", accountId, mode, revision: storage.revision, wabas: wabaIds.length, removedWabas }),
    );
    await Promise.allSettled(
      mode === "relay"
        ? [runStoragePurges(env, accountId), purgeRemovedWabas(env, RUN_CONCURRENCY, accountId)]
        : // Each write carries the mode too; this is for a WABA that gets none for a while.
          wabaIds.slice(0, RUN_MAX_BATCHES).map((wabaId) => getGatewayStubForWaba(env, wabaId).adoptStorage(storage)),
    );
  }
  return controlPlane.storageMode(accountId);
}
