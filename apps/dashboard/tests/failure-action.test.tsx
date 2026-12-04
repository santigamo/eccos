import { describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// SPREAD, not replaced: `mock.module` swaps the module process-wide. The Link stub
// writes its params and search into the href, so an address can be asserted.
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; params?: Record<string, string>; search?: Record<string, string | undefined>; children: ReactNode }) => {
    const path = props.to.replace(/\$(\w+)/g, (_, key: string) => props.params?.[key] ?? "");
    const query = new URLSearchParams(
      Object.entries(props.search ?? {}).flatMap(([k, v]) => (v ? [[k, v]] : [])),
    ).toString();
    return <a href={query ? `${path}?${query}` : path}>{props.children}</a>;
  },
}));

const { FailureActionLink, SupportEmail } = await import("../src/components/dashboard/failure-action");
const { metaErrorCopy, sendTestFailureCopy } = await import("../src/lib/failure");

const withEmail = (node: ReactNode, email: string | null = "support@example.com") =>
  renderToStaticMarkup(<SupportEmail.Provider value={email}>{node}</SupportEmail.Provider>);

describe("FailureActionLink", () => {
  test("a failure with a next step renders one link to it, in the page's scope", () => {
    const action = sendTestFailureCopy("subscription_required", null).action;
    expect(renderToStaticMarkup(<FailureActionLink action={action} />)).toBe('<a href="/billing">Reactivate subscription</a>');
    expect(renderToStaticMarkup(<FailureActionLink action={action} wabaId="W1" />)).toBe(
      '<a href="/billing?wabaId=W1">Reactivate subscription</a>',
    );
  });

  test("the numbers and templates destinations, and a known template opens itself", () => {
    expect(renderToStaticMarkup(<FailureActionLink action={metaErrorCopy("10").action} wabaId="W1" />)).toContain(
      'href="/numbers?wabaId=W1"',
    );
    const template = metaErrorCopy("132015").action;
    expect(renderToStaticMarkup(<FailureActionLink action={template} wabaId="W1" />)).toContain('href="/templates?wabaId=W1"');
    expect(
      renderToStaticMarkup(<FailureActionLink action={template} wabaId="W1" template={{ name: "order_update", language: "es" }} />),
    ).toContain('href="/templates/order_update?wabaId=W1&amp;language=es"');
  });

  test("a failure with nothing to do renders nothing", () => {
    expect(renderToStaticMarkup(<FailureActionLink action={sendTestFailureCopy("rate_limited", null).action} />)).toBe("");
    expect(renderToStaticMarkup(<FailureActionLink action={metaErrorCopy("131056").action} />)).toBe("");
  });

  test("support opens an email naming Meta's code and the number", () => {
    const html = withEmail(<FailureActionLink action={metaErrorCopy("131005").action} code="131005" phoneNumberId="1234" />);
    expect(html).toContain(`href="mailto:support@example.com?subject=${encodeURIComponent("Send error 131005, number 1234")}"`);
  });

  test("the support subject carries no internal code", () => {
    const html = withEmail(<FailureActionLink action={sendTestFailureCopy("graph", null).action} code="graph" phoneNumberId="1234" />);
    expect(html).toContain(`subject=${encodeURIComponent("Send error, number 1234")}"`);
    expect(html).not.toContain("graph");
  });

  test("no support address, or no provider at all, renders no support link", () => {
    const action = metaErrorCopy("131005").action;
    expect(withEmail(<FailureActionLink action={action} code="131005" />, null)).toBe("");
    expect(renderToStaticMarkup(<FailureActionLink action={action} code="131005" />)).toBe("");
  });

  test("Meta destinations open their stable pages in a new tab", () => {
    const href = (action: Parameters<typeof FailureActionLink>[0]["action"]) => renderToStaticMarkup(<FailureActionLink action={action} />);
    const apps = href(sendTestFailureCopy("recipient_not_allowlisted", null).action);
    expect(apps).toContain('href="https://developers.facebook.com/apps/"');
    expect(apps).toContain('target="_blank"');
    expect(apps).toContain('rel="noopener noreferrer"');
    expect(href(metaErrorCopy("131042").action)).toContain('href="https://business.facebook.com/billing_hub/accounts"');
    const account = href(metaErrorCopy("131031").action);
    expect(account).toContain('href="https://business.facebook.com/wa/manage/"');
    expect(account).toContain("Open WhatsApp Manager");
  });
});
