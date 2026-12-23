import { createContext, useContext } from "react";
import type { InboundRow, StorageModeView } from "../server/gateway";

/** The workspace's storage mode as the root read it; null when that read failed, or before an account exists. */
export const StorageModeContext = createContext<StorageModeView | null>(null);

/** Whether the workspace is relay-only. A mode that could not be read is not. */
export function useRelay(): boolean {
  return useContext(StorageModeContext)?.mode === "relay";
}

/** The gateway drops undelivered relay-only content after 72 hours (`RELAY_CONTENT_MAX_AGE_MS`). */
const RELAY_WAITING_DAYS = 3;

/** How long an event waits to be forwarded before it is deleted, from the deployment's own window. */
export function waitingDays(relay: boolean, retentionDays: number | null): number | null {
  return relay ? RELAY_WAITING_DAYS : retentionDays;
}

/** A send stored without its content. The row stays like that after the mode is turned off. */
export function isCutSend(request: string): boolean {
  return request === "{}";
}

/** The same for an event: every full one names a person or the message it reports on. */
export function isCutEvent(row: InboundRow, party: unknown): boolean {
  return row.payload !== "" && !party && row.transport_message_id === null;
}
