import { describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

let supportEmail: string | null = "support@example.com";
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; children: ReactNode }) => <a href={props.to}>{props.children}</a>,
  useLoaderData: () => ({ deployment: { supportEmail } }),
}));

const { FailureActionLink } = await import("../src/components/dashboard/failure-action");
const { metaErrorCopy, sendTestFailureCopy } = await import("../src/lib/failure");

describe("FailureActionLink", () => {
  test("a failure with a next step renders one link to it", () => {
    const html = renderToStaticMarkup(<FailureActionLink action={sendTestFailureCopy("subscription_required", null).action} code="subscription_required" />);
    expect(html).toBe('<a href="/billing">Reactivate subscription</a>');
  });

  test("a failure with nothing to do renders nothing", () => {
    expect(renderToStaticMarkup(<FailureActionLink action={sendTestFailureCopy("rate_limited", null).action} code="rate_limited" />)).toBe("");
    expect(renderToStaticMarkup(<FailureActionLink action={metaErrorCopy("131056").action} code="131056" />)).toBe("");
  });

  test("support opens an email naming the code and the number, only where an address is set", () => {
    const copy = metaErrorCopy("131005");
    const html = renderToStaticMarkup(<FailureActionLink action={copy.action} code="131005" phoneNumberId="1234" />);
    expect(html).toContain(`href="mailto:support@example.com?subject=${encodeURIComponent("Send error 131005, number 1234")}"`);
    supportEmail = null;
    expect(renderToStaticMarkup(<FailureActionLink action={copy.action} code="131005" />)).toBe("");
    supportEmail = "support@example.com";
  });

  test("a Meta destination opens in a new tab", () => {
    const html = renderToStaticMarkup(<FailureActionLink action={sendTestFailureCopy("recipient_not_allowlisted", null).action} code="recipient_not_allowlisted" />);
    expect(html).toContain('href="https://developers.facebook.com/apps/"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});
