import type { AccountWabaResource, WabaCapabilities } from "@eccos/gateway-contract";

/** A WABA's readiness and capabilities, verified unless told otherwise. */
export function readinessOf(
  status: AccountWabaResource["status"],
  send: Partial<WabaCapabilities["send"]> = {},
  imported: WabaCapabilities["import"] = "not_applicable",
): Pick<AccountWabaResource, "readiness" | "capabilities"> {
  const capabilities: WabaCapabilities = {
    receive: { status: "verified", verifiedAt: 1 },
    send: { status: "verified", changedAt: 1, blockCode: null, suspect: false, ...send },
    import: imported,
  };
  const readiness =
    status !== "active"
      ? status
      : capabilities.send.status === "blocked"
        ? "send_blocked"
        : capabilities.send.status === "verified"
          ? "ready"
          : "send_unverified";
  return { readiness, capabilities };
}
