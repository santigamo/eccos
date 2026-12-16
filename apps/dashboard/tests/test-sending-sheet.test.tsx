import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { readinessOf } from "./helpers/capabilities";

/** The Test sending sheet's body before anything has happened: what it asks, and the fix it opens on. */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; search?: Record<string, string>; children: React.ReactNode; className?: string }) => (
    <a href={props.search ? `${props.to}?${new URLSearchParams(props.search)}` : props.to} className={props.className}>
      {props.children}
    </a>
  ),
}));

const { SendCheck } = await import("../src/components/numbers/test-sending-sheet");

const phone = { phoneNumberId: "200", displayPhoneNumber: "+34 622 940 513" };
const render = (send: Parameters<typeof readinessOf>[1], ownerBusiness: { id: string; name: string | null } | null = null) =>
  renderToStaticMarkup(
    <SendCheck waba={{ wabaId: "100", status: "active", ownerBusiness, ...readinessOf("active", send) }} phone={phone} onDone={() => {}} />,
  );
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

describe("Test sending", () => {
  test("an unverified number starts with the message from another phone, and nothing to reply to yet", () => {
    const html = render({ status: "unverified" });
    expect(text(html)).toMatch(/From another phone, send Eccos test [A-Z2-9]{4} to \+34 622 940 513/);
    expect(text(html)).toContain("Copy message");
    expect(text(html)).toContain("Copy number");
    expect(text(html)).toContain("Or scan this QR");
    expect(html).toContain('aria-label="QR code that opens WhatsApp with the message to +34 622 940 513"');
    expect(text(html)).toContain("Waiting for your message.");
    expect(html).not.toContain("Send reply");
    expect(text(html)).toContain("We wait for delivered, not just sent.");
  });

  test("a number with customers already writing is pointed at Conversations, in one short line", () => {
    const html = render({ status: "unverified" });
    expect(html).toContain('href="/conversations?wabaId=100"');
    const line = text(html.match(/<p[^>]*>Customers writing already\?[\s\S]*?<\/p>/)?.[0] ?? "");
    expect(line).toContain("Reply to one in Conversations and you&#x27;re done.");
    expect(line.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length).toBeLessThanOrEqual(12);
    expect(text(html)).toContain("Only one phone? Skip this: your first delivered message verifies it.");
  });

  test("a blocked number opens on the fix, with Meta's code and the way back to the test", () => {
    const body = text(render({ status: "blocked", blockCode: "2593184" }));
    expect(body).toContain("Send blocked");
    expect(body).toContain("Meta error 2593184");
    expect(body).toContain("1 · Business Settings → Billing and payments → Accounts → your WhatsApp account");
    expect(body).toContain("2 · Payment methods → Set as default on your card");
    expect(body).toContain("3 · If the old provider&#x27;s line isn&#x27;t shown as removed, ask them to revoke it");
    expect(body).toContain("I fixed it, test again");
    expect(body).not.toContain("portfolio");
  });

  test("a billing block names the portfolio that owns the account, once Meta has said", () => {
    const body = text(render({ status: "blocked", blockCode: "10" }, { id: "900100200", name: "Example Group" }));
    expect(body).toContain("Fix the billing in the portfolio Example Group (ID 900100200), the one that owns this WhatsApp account.");
  });

  test("stays square", () => {
    const html = render({ status: "unverified" }) + render({ status: "blocked", blockCode: "10" });
    expect(html.replace(/rounded-none/g, "")).not.toMatch(/rounded-/);
  });
});
