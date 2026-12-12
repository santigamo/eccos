// The operator's policy suspension of an account, kept apart from its billing status so a billing
// update can never lift it: sends answer `account_suspended`, forwarding is held, and no number
// can be connected. Set and cleared only by the operator (`GatewayRPC.setAccountSuspension`).

export const ACCOUNT_SUSPENDED = "account_suspended";

/** By message: an error crosses the Durable Object boundary without its class. */
export const ACCOUNT_SUSPENDED_ERROR = "account suspended by the operator";

export const SUSPENDED_SEND_ERROR = "this account is suspended, so it cannot send messages";

export const SUSPENSION_COLUMNS = { suspended_reason: "TEXT", suspended_at: "INTEGER" } as const;

/** A short snake_case code the operator chooses (`policy_violation`, `meta_request`...), never prose. */
const REASON = /^[a-z][a-z0-9_]{0,63}$/;

export function isAccountSuspended(error: unknown): boolean {
  return (error instanceof Error ? error.message : String(error)).includes(ACCOUNT_SUSPENDED_ERROR);
}

export function validateSuspensionReason(reason: string | null): string | null {
  if (reason === null) return null;
  if (typeof reason !== "string" || !REASON.test(reason)) {
    throw new Error("invalid reason: expected a snake_case code of up to 64 characters");
  }
  return reason;
}

export function suspensionOf(sql: SqlStorage, accountId: string): { reason: string; at: number } | null {
  const row = sql.exec("SELECT suspended_reason, suspended_at FROM accounts WHERE account_id = ?", accountId).toArray()[0];
  return typeof row?.suspended_reason === "string" ? { reason: row.suspended_reason, at: Number(row.suspended_at) } : null;
}
