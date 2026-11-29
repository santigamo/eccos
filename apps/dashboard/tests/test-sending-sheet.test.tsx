import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { readinessOf } from "./helpers/capabilities";

/** The Test sending sheet's body before anything has happened: what it asks, and the fix it opens on. */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; children: React.ReactNode; className?: string }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
}));

const { SendCheck } = await import("../src/components/numbers/test-sending-sheet");

const phone = { phoneNumberId: "200", displayPhoneNumber: "+34 622 940 513" };
const render = (send: Parameters<typeof readinessOf>[1]) =>
  renderToStaticMarkup(
    <SendCheck waba={{ wabaId: "100", status: "active", ...readinessOf("active", send) }} phone={phone} canBroadcast onDone={() => {}} />,
  );
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

describe("Test sending", () => {
  test("an unverified number starts with the message from another phone, and nothing to reply to yet", () => {
    const html = render({ status: "unverified" });
    expect(text(html)).toContain("Write to your number from another phone");
    expect(html).toMatch(/“Eccos test [A-Z2-9]{4}”/);
    expect(text(html)).toContain("Waiting for your message.");
    expect(html).not.toContain("Send reply");
    expect(text(html)).toContain("We wait for delivered, not just sent.");
    expect(text(html)).toContain("The first message Meta delivers verifies sending on its own.");
  });

  test("a blocked number opens on the fix, with Meta's code and the way back to the test", () => {
    const body = text(render({ status: "blocked", blockCode: "2593184" }));
    expect(body).toContain("Send blocked");
    expect(body).toContain("Meta error 2593184");
    expect(body).toContain("1 · Business Settings → Billing and payments → Accounts → your WhatsApp account");
    expect(body).toContain("2 · Payment methods → Set as default on your card");
    expect(body).toContain("3 · If the old provider&#x27;s line isn&#x27;t shown as removed, ask them to revoke it");
    expect(body).toContain("I fixed it, test again");
  });

  test("stays square", () => {
    const html = render({ status: "unverified" }) + render({ status: "blocked", blockCode: "10" });
    expect(html.replace(/rounded-none/g, "")).not.toMatch(/rounded-/);
  });
});
