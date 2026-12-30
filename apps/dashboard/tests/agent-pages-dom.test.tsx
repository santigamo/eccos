/**
 * The person's agent pages in a real DOM (happy-dom): the claim page keeps its token out of the
 * address bar and does not flash "incomplete" before it reads it, the approval page has a
 * pending state and reads times in the viewer's zone, and Connected agents confirms a revoke, keeps it open
 * while it runs, and names the workspace it lists.
 */

import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { type ReactNode, StrictMode } from "react";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

GlobalRegistrator.register({ url: "http://localhost:3000/" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { renderToStaticMarkup } = await import("react-dom/server");
const { Route: claimRoute } = await import("../src/routes/claim");
const { Route: approveRoute, ApproveView } = await import("../src/routes/agents.approve");
// Another file's router mock (process-global in Bun) may hand back the options themselves, without `.options`.
const optionsOf = <T,>(route: { options?: T }) => route.options ?? (route as T);
const claimOptions = optionsOf(claimRoute);
const approveOptions = optionsOf(approveRoute);
const { ConnectedAgentsPanel, revokeDialogChange } = await import("../src/components/dashboard/connected-agents");

const UNTIL = Date.UTC(2026, 11, 14, 10, 42);
let unmount: (() => void) | null = null;

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

async function mount(path: string, node: ReactNode): Promise<HTMLElement> {
  window.history.replaceState(null, "", path);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(node));
  unmount = () => root.unmount();
  return host;
}

const buttonIn = (scope: ParentNode, label: string) => {
  const found = [...scope.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
  if (!found) throw new Error(`no button "${label}"`);
  return found as HTMLButtonElement;
};

describe("the claim page", () => {
  const ClaimPage = claimOptions.component!;
  const TOKEN = `${"a".repeat(11)}.${"b".repeat(43)}`;

  test("is not indexed and sends no referrer", () => {
    const meta = (claimOptions.head as () => { meta: Array<Record<string, string>> })().meta;
    expect(meta).toContainEqual({ name: "robots", content: "noindex" });
    expect(meta).toContainEqual({ name: "referrer", content: "no-referrer" });
  });

  test("the server render, before the fragment is read, says nothing about an incomplete link", () => {
    expect(renderToStaticMarkup(<ClaimPage />)).not.toContain('role="alert"');
  });

  test("takes the token out of the address bar on mount and keeps it for Reveal", async () => {
    // client.tsx mounts in StrictMode, which runs the mount effect twice in development.
    const host = await mount(
      `/claim#${TOKEN}`,
      <StrictMode>
        <ClaimPage />
      </StrictMode>,
    );
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/claim");
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(buttonIn(host, "Reveal").disabled).toBe(false);
  });

  test("a link without its token says so", async () => {
    const host = await mount("/claim", <ClaimPage />);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("incomplete");
  });
});

describe("the approval page", () => {
  const view = {
    state: "pending" as const,
    clientName: "Claude",
    workspaceName: "Shop",
    tool: "api_key_revoke",
    args: [{ name: "keyId", value: "key_1" }],
  };

  test("has a pending state while the request loads", () => {
    expect(approveOptions.pendingComponent).toBeDefined();
  });

  test("says until when once approved", async () => {
    const host = await mount("/agents/approve", <ApproveView view={view} approve={async () => ({ ok: true, until: UNTIL })} />);
    await act(async () => buttonIn(host, "Approve all for 24 hours").click());
    expect(host.textContent).toMatch(/until 14 Dec 2026\D+\d{2}:42\./);
  });

  test("shows the arguments and approves only that call", async () => {
    const asked: boolean[] = [];
    const approve = async (once: boolean) => {
      asked.push(once);
      return { ok: true as const, until: UNTIL };
    };
    const host = await mount("/agents/approve", <ApproveView view={view} approve={approve} />);
    expect(host.querySelector("dl")?.textContent).toBe("keyIdkey_1");
    await act(async () => buttonIn(host, "Approve only this action").click());
    expect(asked).toEqual([true]);
    expect(host.textContent).toContain("may run this action once");
  });

  test("offers only 24 hours when the arguments were not kept", async () => {
    const host = await mount("/agents/approve", <ApproveView view={{ ...view, args: null }} approve={async () => ({ ok: true, until: UNTIL })} />);
    expect([...host.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Approve all for 24 hours"]);
  });

  test("mentions the authenticator code only to a user who set up two-factor", async () => {
    const approve = async () => ({ ok: true as const, until: UNTIL });
    const without = await mount("/agents/approve", <ApproveView view={view} approve={approve} />);
    expect(without.textContent).not.toContain("authenticator code");
    act(() => unmount?.());
    const enrolled = await mount("/agents/approve", <ApproveView view={view} approve={approve} twoFactorEnabled />);
    expect(enrolled.textContent).toContain("You will confirm with your authenticator code.");
  });
});

describe("Connected agents", () => {
  const list = {
    organizationId: "org-shown",
    agents: [{ clientId: "client-1", name: "Claude", connectedAt: UNTIL - 86_400_000, elevatedUntil: UNTIL }],
    serverUrl: "https://mcp.example.com/mcp",
  };

  test("always shows the MCP server URL to copy and the guide, with or without agents", async () => {
    for (const agents of [list.agents, []]) {
      const host = await mount("/settings", <ConnectedAgentsPanel list={{ ...list, agents }} />);
      expect(host.textContent).toContain("https://mcp.example.com/mcp");
      buttonIn(host, "Copy");
      expect(host.querySelector('a[href="https://docs.eccos.chat/mcp"]')?.textContent).toBe("How to connect an agent");
      act(() => unmount?.());
    }
  });

  test("reads its times in the viewer's zone, and End names the workspace listed", async () => {
    const calls: unknown[] = [];
    const actions = { end: async (input: unknown) => void calls.push(input), revoke: async () => {} };
    const host = await mount("/settings", <ConnectedAgentsPanel list={list} actions={actions} />);
    expect(host.textContent).toMatch(/Connected 13 Dec 2026\D+\d{2}:42/);
    expect(host.textContent).toMatch(/until 14 Dec 2026\D+\d{2}:42/);
    expect(host.textContent).not.toContain("UTC");
    await act(async () => buttonIn(host, "End sensitive actions").click());
    expect(calls).toEqual([{ data: { clientId: "client-1", organizationId: "org-shown" } }]);
  });

  // The confirmation itself is a base-ui portal, which renders nothing once an earlier file in
  // the same process evaluated base-ui without a DOM (billing-page.test.tsx), so only the
  // order-independent half is asserted: the first click revokes nothing.
  test("Revoke asks first: the first click revokes nothing", async () => {
    const calls: unknown[] = [];
    const actions = { end: async () => {}, revoke: async (input: unknown) => void calls.push(input) };
    const host = await mount("/settings", <ConnectedAgentsPanel list={list} actions={actions} />);
    await act(async () => buttonIn(host, "Revoke").click());
    expect(calls).toEqual([]);
  });

  test("the revoke dialog does not close on Escape while the revoke is in flight", () => {
    let closed = 0;
    revokeDialogChange("client-1", () => closed++)(false);
    expect(closed).toBe(0);
    revokeDialogChange(null, () => closed++)(false);
    expect(closed).toBe(1);
  });
});
