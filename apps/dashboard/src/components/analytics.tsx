import { useEffect } from "react";
import {
  analyticsBootstrapScript,
  BEFORE_SEND_HOOK,
  linkVisit,
  VERIFIED_PARAM,
  whenUmamiReady,
  type AnalyticsConfig,
} from "../lib/analytics";

export { VERIFIED_PARAM };

/** `path` marked, so its first page links the visit (`LinkVerifiedVisit`). */
export function markVerified(path: string): string {
  const url = new URL(path, window.location.origin);
  url.searchParams.set(VERIFIED_PARAM, "1");
  return url.pathname + url.search + url.hash;
}

/** Null config renders nothing: no tracker, no hook. Pageviews are Umami's own, under the signed-in user's hashed id. */
export function AnalyticsScripts({ analytics }: { analytics: AnalyticsConfig | null }) {
  if (!analytics) return null;
  return (
    <>
      {/* Server and client bundles serialize the hook differently (minified); it already ran, so the mismatch is harmless. */}
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: built from module code only; no request or user value reaches it. */}
      <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: analyticsBootstrapScript() }} />
      <script
        defer
        src={analytics.scriptUrl}
        data-website-id={analytics.websiteId}
        data-domains={analytics.domains ?? undefined}
        // The tracker identifies before its first pageview, so a page load is one session, not two.
        data-distinct-id={analytics.userId ?? undefined}
        data-do-not-track="true"
        data-before-send={BEFORE_SEND_HOOK}
      />
    </>
  );
}

/**
 * A sign-up's verification link signs the user in on the server, so the visit that led to it is
 * linked here, on the first signed-in page, once: the marker leaves the address at once.
 */
export function LinkVerifiedVisit({ analytics }: { analytics: AnalyticsConfig | null }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get(VERIFIED_PARAM) !== "1") return;
    url.searchParams.delete(VERIFIED_PARAM);
    window.history.replaceState(window.history.state, "", url);
    void whenUmamiReady().then((umami) => {
      if (umami) linkVisit(analytics);
    });
  }, [analytics]);
  return null;
}
