import type { ConnectFailureCode } from "@eccos/gateway-contract";
import type { EmbeddedSignupConfig, SessionEvent } from "../embedded-signup";

/** Where the landing page lives, and the APIs only it calls. */
export const CONNECT_LINK_PATH = "/connect";
export const CONNECT_LINK_API = "/api/connect-link/";
/** A platform's connect session opens the same page (`#session=<state>`), for its own customer. */
export const CONNECT_SESSION_API = "/api/connect-session/";

const SESSION_PREFIX = "session=";

/** The connect session's state a page token carries, or null for a connection link's token. */
export function sessionState(token: string): string | null {
  if (!token.startsWith(SESSION_PREFIX)) return null;
  try {
    return decodeURIComponent(token.slice(SESSION_PREFIX.length)) || null;
  } catch {
    return null;
  }
}

export type LinkView =
  | {
      status: "ready";
      workspace: string;
      inviter: string;
      closed: boolean;
      signup: EmbeddedSignupConfig | null;
      /** A connect session's page: the customer may also connect a new number, and goes back to the platform. */
      session?: true;
      /** The platform's page for a customer who gives up. */
      back?: string | null;
    }
  | { status: "gone"; inviter: string | null };

export type LinkStart = { ok: true; state: string } | { ok: false; code: "gone" | "subscription_required" | "failed" };

export type LinkOutcome =
  /** `leftOut`: some numbers were not connected, because the workspace cannot add new ones. */
  | { outcome: "connected"; phone: string | null; leftOut?: true }
  /** Registered, but the number is missing or its setup failed: the workspace admin finishes it. */
  | { outcome: "pending" }
  /** The exchange broke off: something may have been registered, so the bearer must not retry. */
  | { outcome: "unknown" }
  /** Another exchange holds the link right now. The same code may be sent again. */
  | { outcome: "busy" }
  | { outcome: ConnectFailureCode | "gone" };

/** A connect session's exchange also says where its browser goes now: back to the platform. */
export type SessionOutcome = LinkOutcome & { back?: string };

/** The answer, or why there is none. The token only ever travels in a POST body. */
async function post<T>(action: string, body: Record<string, unknown>, api = CONNECT_LINK_API): Promise<T | "limited" | "unreachable"> {
  try {
    const response = await fetch(`${api}${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.status === 429) return "limited";
    if (!response.ok) return "unreachable";
    return (await response.json()) as T;
  } catch {
    return "unreachable";
  }
}

/** The page's API, for either kind of token. A session's state is minted already, so `start` only hands it back. */
export const connectLinkApi = {
  view: (token: string) => {
    const state = sessionState(token);
    return state ? post<LinkView>("view", { state }, CONNECT_SESSION_API) : post<LinkView>("view", { token });
  },
  start: (token: string): Promise<LinkStart | "limited" | "unreachable"> => {
    const state = sessionState(token);
    return state ? Promise.resolve({ ok: true, state }) : post<LinkStart>("start", { token });
  },
  exchange: (token: string, code: string, state: string) =>
    sessionState(token)
      ? post<SessionOutcome>("exchange", { state, code }, CONNECT_SESSION_API)
      : post<SessionOutcome>("exchange", { token, code, state }),
  event: (token: string, event: SessionEvent) => {
    const state = sessionState(token);
    void (state ? post<unknown>("event", { state, event }, CONNECT_SESSION_API) : post<unknown>("event", { token, event }));
  },
};
