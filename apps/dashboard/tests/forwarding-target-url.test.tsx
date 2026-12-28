import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** The workspace's forwarding URL on /webhooks: what the console refuses to save, and what it says. */

GlobalRegistrator.register({ url: "http://localhost:3000/webhooks" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const gateway = await import("../src/server/gateway");
// Mocks are process-global: later files get the real function back.
const real = gateway.setAccountWebhook as unknown as (input: unknown) => Promise<unknown>;
let sent: unknown[] = [];
let write = real;
mock.module("../src/server/gateway", () => ({ ...gateway, setAccountWebhook: (input: unknown) => write(input) }));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ShownWorkspaceContext } = await import("../src/lib/shown-workspace");
const { ForwardingTargetPanel } = await import("../src/components/dashboard/forwarding-target?url" as "../src/components/dashboard/forwarding-target");

let unmount: (() => void) | null = null;
afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});
afterAll(async () => {
  write = real;
  await GlobalRegistrator.unregister();
});

async function save(url: string): Promise<HTMLElement> {
  sent = [];
  write = async (input) => {
    sent.push((input as { data: unknown }).data);
    return { ok: true, data: { ok: true, savedAt: 1, changed: true } };
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  unmount = () => root.unmount();
  await act(async () => root.render(
      <ShownWorkspaceContext.Provider value="org-shown">
        <ForwardingTargetPanel config={{ url, hasSecret: false }} />
      </ShownWorkspaceContext.Provider>,
    ));
  await act(async () => {
    host.querySelector("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  return host;
}

test.each(["", "hooks.example.com/eccos", "https://my-assistant", "http://hooks.example.com/eccos", "https://192.168.1.10/hook"])("%s is not sent, and the console says what to paste", async (url) => {
  const host = await save(url);
  expect(sent).toEqual([]);
  expect(host.textContent).toContain("Paste the full address of your server");
});

test("a full address is saved, without the spaces around it", async () => {
  const host = await save(" https://hooks.example.com/eccos ");
  expect(sent).toEqual([{ url: "https://hooks.example.com/eccos", organizationId: "org-shown" }]);
  expect(host.textContent).toContain("Saved. Forwarding target updated.");
});
