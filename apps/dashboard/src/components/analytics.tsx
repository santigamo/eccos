import {
  analyticsBootstrapScript,
  BEFORE_SEND_HOOK,
  type AnalyticsConfig,
} from "../lib/analytics";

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
