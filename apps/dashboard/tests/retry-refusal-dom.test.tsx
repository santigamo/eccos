import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type { ComponentType, ReactNode } from "react";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** Retry on a batch whose content is gone: /deliveries and /events say so where the operator pressed it. */

GlobalRegistrator.register({ url: "http://localhost:3000/events" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

let loaderData: unknown;
let searchParams: Record<string, unknown> = {};
const rootData = { ok: false, kind: "unreachable", error: "down" };

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  useRouterState: () => false,
  createFileRoute: () => (opts: unknown) => ({
    ...(opts as object),
    useLoaderData: () => loaderData,
    useSearch: () => searchParams,
    useNavigate: () => () => {},
  }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useLoaderData: () => rootData,
  useRouter: () => ({ invalidate: async () => {}, state: { matches: [] } }),
}));

type Fn = (input?: unknown) => Promise<unknown>;
const gateway = await import("../src/server/gateway");
// Mocks are process-global: later files get the real parts back.
const realRetry = gateway.retryDelivery as unknown as Fn;
let retry: Fn = realRetry;
mock.module("../src/server/gateway", () => ({ ...gateway, retryDelivery: (input?: unknown) => retry(input) }));

// Base UI opens no dialog when an earlier file loaded it without a DOM, so the sheet is plain here.
type Props = { children?: ReactNode };
const sheet = { ...(await import("../src/components/ui/sheet")) };
let plain = true;
const stand = (Real: unknown, Plain: ComponentType<Props>) => {
  const Part = Real as ComponentType<Props>;
  return (props: Props) => (plain ? <Plain {...props} /> : <Part {...props} />);
};
mock.module("../src/components/ui/sheet", () => ({
  ...sheet,
  Sheet: stand(sheet.Sheet, ({ children }) => <div>{children}</div>),
  SheetContent: stand(sheet.SheetContent, ({ children }) => <section data-sheet>{children}</section>),
  SheetTitle: stand(sheet.SheetTitle, ({ children }) => <h2>{children}</h2>),
}));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const routes = {
  events: await import("../src/routes/events?retry"),
  deliveries: await import("../src/routes/deliveries?retry"),
};

const NOT_KEPT = "Its content is no longer kept, so it cannot be sent again.";
const batch = { id: 7, phone_number_id: "PN1", payload: "", status: "failed", attempts: 6, next_attempt_at: 1, created_at: 1, finished_at: 2, last_error: "500" };
const event = {
  id: 3,
  phone_number_id: "PN1",
  type: "reply",
  received_at: 1,
  transport_message_id: null,
  message_id: "wamid.B",
  payload: JSON.stringify({ type: "reply", at: 1, messageId: "wamid.B", phoneNumberId: "PN1" }),
  delivery_id: 7,
  delivery_status: "failed",
  delivery_attempts: 6,
};

let unmount: (() => void) | null = null;
afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
});
afterAll(async () => {
  retry = realRetry;
  plain = false;
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

/** Renders the page (the mode is off: no provider) and presses Retry in `scope`. */
async function pressRetry(route: keyof typeof routes, search: object, data: unknown[], scope = "body") {
  loaderData = { ok: true, data };
  searchParams = { wabaId: "waba-a", ...search };
  const Screen = (routes[route].Route as unknown as { component: ComponentType }).component;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<Screen />));
  unmount = () => root.unmount();
  const button = document.querySelector<HTMLButtonElement>(`${scope} [aria-label="Retry batch 7"]`);
  await act(async () => button!.click());
  return [...document.querySelectorAll('[role="alert"]')];
}

const refused = (previousStatus: string): Fn => async () => ({ ok: true, data: { ok: false, previousStatus } });

test.each([
  ["deliveries", batch],
  ["events", event],
] as const)("/%s says a batch emptied while the mode was on cannot be sent again, once it is off", async (route, row) => {
  retry = refused("failed");
  const alerts = await pressRetry(route, {}, [row]);
  expect(alerts.map((alert) => alert.textContent)).toEqual([NOT_KEPT]);
});

test("a held batch is refused without claiming that its content is gone", async () => {
  retry = refused("held");
  expect(await pressRetry("deliveries", {}, [batch])).toEqual([]);
});

test("a retry pressed in the event's sheet answers in the sheet, not behind it", async () => {
  retry = refused("failed");
  const alerts = await pressRetry("events", { event: 3 }, [event], "[data-sheet]");
  expect(alerts.map((alert) => alert.textContent)).toEqual([NOT_KEPT]);
  expect(alerts[0]!.closest("[data-sheet]")).not.toBeNull();
});
