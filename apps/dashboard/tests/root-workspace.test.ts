import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, mock, spyOn, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** Another tab moved the session: what the root's loader gives a page that shows the first workspace. */

GlobalRegistrator.register({ url: "http://localhost:3000/webhooks" });
installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const organizations = { ...(await import("../src/organizations")) };
let active: string | null = null;
// Mocks are process-global: later files get the real function back.
let standIn = true;
mock.module("../src/organizations", () => ({
  ...organizations,
  getSessionUser: (...args: []) => (standIn ? Promise.resolve({ activeWorkspaceId: active, workspaces: [] }) : organizations.getSessionUser(...args)),
}));
const { Route } = await import("../src/routes/__root");
const { WORKSPACE_KEY, showRoot } = await import("../src/lib/shown-workspace");

afterAll(async () => {
  standIn = false;
  showRoot({});
  await GlobalRegistrator.unregister();
});

const loader = Route.options.loader as unknown as (ctx: unknown) => Promise<{ user: { activeWorkspaceId: string | null }; error: string }>;
const read = (workspace: string | null) => {
  active = workspace;
  const take = async () => ({ ok: false, kind: "unreachable", error: `read in ${workspace}` });
  return loader({ deps: {}, context: { bootstrap: { take } }, location: { pathname: "/webhooks" } });
};

test("the root never changes workspace under a page: it loads the page again and keeps what it shows", async () => {
  const reload = spyOn(window.location, "reload").mockImplementation(() => {});
  const first = await read("org-a");
  showRoot(first);
  expect(localStorage.getItem(WORKSPACE_KEY)).toBe("org-a");

  expect((await read("org-a")).error).toBe("read in org-a");
  expect(reload).toHaveBeenCalledTimes(0);
  expect(await read("org-b")).toBe(first);
  expect(reload).toHaveBeenCalledTimes(1);
  // Signed out, or out of every workspace: what was read says so.
  expect((await read(null)).user.activeWorkspaceId).toBeNull();
  expect(reload).toHaveBeenCalledTimes(1);
});
