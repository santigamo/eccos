import { createContext, useContext } from "react";
import { type ConnectCopy, en } from "../../lib/connect-flow/en";

const ConnectCopyContext = createContext<ConnectCopy>(en);

export const ConnectCopyProvider = ConnectCopyContext.Provider;

/** The connect flow's words, in the language the wizard shows. */
export function useConnectCopy(): ConnectCopy {
  return useContext(ConnectCopyContext);
}
