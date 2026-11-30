import type { ConnectLinkSummary } from "@eccos/gateway-contract";
import { type NumbersCopy, en } from "../../messages/numbers/en";

/** Where a connection link stands, as its dialog says it. */
export function linkStatusLine(link: ConnectLinkSummary, m: NumbersCopy["link"]["states"] = en.link.states): string {
  switch (link.state) {
    case "pending":
      return m.pending;
    case "opened":
      return m.opened;
    case "connected":
      return m.connected(link.connectedPhone ?? null);
    case "unconfirmed":
      return m.unconfirmed;
    case "expired":
      return m.expired;
  }
}

/** A link somebody may still be about to use. */
export function linkIsLive(link: ConnectLinkSummary): boolean {
  return link.state === "pending" || link.state === "opened";
}
