/** The secret claim's page and API on the console (design § 3.6); apps/mcp builds its links from the same paths. */
export const CLAIM_PATH = "/claim";
export const CLAIM_API = "/api/claim";

/**
 * The claim token from the URL fragment, then taken out of the address bar so it is not left in
 * history, a bookmark or a shared screen. Kept nowhere else: a reload asks for the link again.
 */
export function takeClaimToken(win: Window = window): string | null {
  const token = win.location.hash.slice(1);
  if (token) win.history.replaceState(win.history.state, "", win.location.pathname + win.location.search);
  return token || null;
}
