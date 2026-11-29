import { useMessages } from "../../i18n/context";
import { connectFlow } from "../../messages/connect-flow";
import type { ConnectCopy } from "../../messages/connect-flow/en";

/** The connect flow's words, in the console's language. */
export function useConnectCopy(): ConnectCopy {
  return useMessages(connectFlow);
}
