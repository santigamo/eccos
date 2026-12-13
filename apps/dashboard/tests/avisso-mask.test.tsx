import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/**
 * The support widget's screenshot covers `[data-avisso-mask]` (and password inputs): every secret
 * the console displays sits inside one, so a capture sent to support never carries it.
 */

GlobalRegistrator.register({ url: "http://localhost:3000/" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { IssuedKeyNotice, SendSnippet } = await import("../src/components/dashboard/api-keys");
const { BackupCodes, VerifyStep } = await import("../src/components/dashboard/two-factor");
const { SigningSecretField } = await import("../src/components/dashboard/forwarding-target");
const { ConnectLinkPanel } = await import("../src/components/dashboard/connect-link-dialog");
const { SendTest } = await import("../src/components/setup-paths/send-test");
const { PasswordField } = await import("../src/components/auth/password-field");
const { TwoFactorCodeForm } = await import("../src/components/auth/two-factor-code-form");
const { Route: claimRoute } = await import("../src/routes/claim");
// Another file's router mock (process-global in Bun) may hand back the options themselves, without `.options`.
const ClaimPage = ((claimRoute as { options?: { component?: () => ReactNode } }).options ?? (claimRoute as { component?: () => ReactNode })).component!;

let unmount: (() => void) | null = null;
afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});
afterAll(() => GlobalRegistrator.unregister());

async function mount(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(node));
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))));
  unmount = () => root.unmount();
  return host;
}

/** Where the secret shows: each text node or input value holding it, and whether a mask covers it. */
function showings(host: HTMLElement, secret: string): boolean[] {
  const found: boolean[] = [];
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.includes(secret)) found.push(Boolean(node.parentElement?.closest("[data-avisso-mask]")));
  }
  for (const input of host.querySelectorAll("input")) {
    if (input.value.includes(secret)) found.push(Boolean(input.closest("[data-avisso-mask]")));
  }
  return found;
}

const NO_LINK = async () => ({ ok: true, data: { link: null, url: null } });
type Load = NonNullable<Parameters<typeof ConnectLinkPanel>[0]["load"]>;

const SECRETS: [string, string, () => ReactNode][] = [
  ["a new API key", "ek_secret_123", () => <IssuedKeyNotice issued={{ keyId: "key_new", apiKey: "ek_secret_123" }} onDone={() => {}} />],
  ["the send snippet carrying it", "ek_secret_123", () => <SendSnippet wabaId="waba-a" gatewayOrigin="https://gw.example" apiKey="ek_secret_123" />],
  [
    "the key on /setup's send test",
    "ek_setup_456",
    () => <SendTest wabaId="waba-a" phoneNumberId="pn-1" apiKey="ek_setup_456" gatewayOrigin={null} onBack={() => {}} onSuccess={() => {}} />,
  ],
  ["the backup codes", "abcd-efgh", () => <BackupCodes codes={["abcd-efgh", "ijkl-mnop"]} onDone={() => {}} />],
  ["the TOTP secret", "JBSWY3DPEHPK3PXP", () => <VerifyStep totpURI="otpauth://totp/Eccos:a?secret=JBSWY3DPEHPK3PXP" onVerified={() => {}} />],
  [
    "a revealed signing secret",
    "whsec_plain",
    () => <SigningSecretField value="whsec_plain" revealed hasStoredSecret={false} onChange={() => {}} onGenerate={() => {}} onToggleReveal={() => {}} />,
  ],
  [
    "a connection link",
    "0123456789abcdef.first",
    () => (
      <ConnectLinkPanel
        load={
          (async () => ({
            ok: true,
            data: { link: { state: "pending", expiresAt: 1, connectedPhone: null, creatorUserId: "u" }, url: "http://localhost:3000/connect#0123456789abcdef.first" },
          })) as unknown as Load
        }
      />
    ),
  ],
];

describe("every secret on screen is masked for the widget's screenshot", () => {
  test.each(SECRETS)("%s", async (_name, secret, node) => {
    const found = showings(await mount(node()), secret);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every(Boolean)).toBe(true);
  });

  test("a secret revealed on /claim", async () => {
    window.history.replaceState(null, "", `/claim#${"a".repeat(11)}.${"b".repeat(43)}`);
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response("sk_claimed_789")) as unknown as typeof fetch;
    try {
      const host = await mount(<ClaimPage />);
      const reveal = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Reveal");
      await act(async () => reveal?.click());
      const found = showings(host, "sk_claimed_789");
      expect(found.length).toBeGreaterThan(0);
      expect(found.every(Boolean)).toBe(true);
    } finally {
      globalThis.fetch = realFetch;
      window.history.replaceState(null, "", "/");
    }
  });

  test("a revealed password", async () => {
    const host = await mount(<PasswordField id="pw" label="Password" value="pw_secret_1" onChange={() => {}} autoComplete="current-password" />);
    await act(async () => host.querySelector("button")?.click());
    expect(host.querySelector("input")?.type).toBe("text");
    expect(showings(host, "pw_secret_1")).toEqual([true]);
  });

  test("a typed code or backup code", async () => {
    const host = await mount(<TwoFactorCodeForm verify={async () => null} onVerified={() => {}} />);
    const input = host.querySelector("input") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "abcd-efgh");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(showings(host, "abcd-efgh")).toEqual([true]);
  });

  test("the TOTP QR code", async () => {
    const host = await mount(<VerifyStep totpURI="otpauth://totp/Eccos:a?secret=JBSWY3DPEHPK3PXP" onVerified={() => {}} />);
    expect(host.querySelector('svg[role="img"]')?.closest("[data-avisso-mask]")).not.toBeNull();
  });

  test("the send snippet stays readable without a key in it", async () => {
    const host = await mount(<SendSnippet wabaId="waba-a" gatewayOrigin="https://gw.example" />);
    expect(host.querySelector("pre")?.hasAttribute("data-avisso-mask")).toBe(false);
  });

  test("no link, nothing to mask", async () => {
    const host = await mount(<ConnectLinkPanel load={NO_LINK as unknown as Load} />);
    expect(host.querySelector("[data-avisso-mask]")).toBeNull();
  });
});
