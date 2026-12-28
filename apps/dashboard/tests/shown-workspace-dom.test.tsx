import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost:3000/webhooks" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterAll(() => GlobalRegistrator.unregister());

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ShownWorkspaceProvider, useShownWorkspace } = await import("../src/lib/shown-workspace");

const Shown = () => useShownWorkspace().organizationId ?? "none";

test("a root refreshed after another tab switched does not change the workspace the page says it shows", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const seen = [null, "org-a", "org-b", null].map((current) => {
    act(() => root.render(<ShownWorkspaceProvider current={current}><Shown /></ShownWorkspaceProvider>));
    return host.textContent;
  });
  expect(seen).toEqual(["none", "org-a", "org-a", "org-a"]);
  act(() => root.unmount());
});
