import { createFileRoute } from "@tanstack/react-router";
import { ConnectLinkLanding } from "../components/connect-link/landing";
import { useMessages } from "../i18n/context";
import { browserLocale } from "../i18n/locales";
import { connectLink } from "../messages/connect-link";
import { getRequestLocale } from "../server/locale";

/**
 * The connection-link landing page: public, in the console's languages. The
 * token rides in the URL fragment, so loading this page sends it nowhere and
 * changes nothing.
 */
export const Route = createFileRoute("/connect")({
  // Server-rendered in the cookie's or Accept-Language's language; the browser reads the same cookie.
  loader: () => (typeof window === "undefined" ? getRequestLocale().catch(() => "en" as const) : browserLocale()),
  staleTime: Number.POSITIVE_INFINITY,
  head: ({ loaderData }) => {
    const copy = connectLink[loaderData ?? "en"];
    return {
      meta: [
        { title: `${copy.pageTitle} · Eccos` },
        { name: "description", content: copy.summary },
        { property: "og:title", content: copy.pageTitle },
        { property: "og:description", content: copy.summary },
        { name: "robots", content: "noindex" },
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: ConnectLinkPage,
});

function ConnectLinkPage() {
  return <ConnectLinkLanding copy={useMessages(connectLink)} />;
}
