import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ComponentType, ReactNode } from "react";
import { HEALTH_DATA_LIMIT } from "@eccos/gateway-contract/health-data";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** Settings' message storage panel in a real DOM: the confirmation, the step-up and the deletion's progress. */

GlobalRegistrator.register({ url: "http://localhost:3000/settings" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({ ...routerModule, useRouter: () => ({ invalidate: async () => {} }) }));

type Fn = (input?: unknown) => Promise<unknown>;
const NAMES = ["getStorageMode", "previewStorageMode", "setStorageMode"] as const;
type Name = (typeof NAMES)[number];
const gateway = await import("../src/server/gateway");
// The mock is process-global: later files must get the real functions back.
const real = Object.fromEntries(NAMES.map((n) => [n, gateway[n] as unknown as Fn])) as Record<Name, Fn>;
let stubs = { ...real };
let calls: [Name, unknown][] = [];
mock.module("../src/server/gateway", () => ({
  ...gateway,
  ...Object.fromEntries(
    NAMES.map((name) => [
      name,
      (input?: unknown) => {
        calls.push([name, input]);
        return stubs[name](input);
      },
    ]),
  ),
}));

// Base UI decides at load whether there is a DOM, and an earlier test file may have loaded it without
// one: then no dialog opens. Here its parts are plain elements; later files get the real ones back.
const dialog = { ...(await import("../src/components/ui/alert-dialog")) };
let plain = true;
const stand = (Real: ComponentType<Props>, Plain: ComponentType<Props>) => (props: Props) => (plain ? <Plain {...props} /> : <Real {...props} />);
type Props = { children?: ReactNode; disabled?: boolean; onOpenChange?: (open: boolean) => void };
/** What the plain dialog's Cancel calls, as Base UI's does. */
let requestClose: Props["onOpenChange"];
const block = ({ children }: Props) => <div>{children}</div>;
mock.module("../src/components/ui/alert-dialog", () => ({
  ...dialog,
  AlertDialog: stand(dialog.AlertDialog as ComponentType<Props>, ({ children, onOpenChange }) => {
    requestClose = onOpenChange;
    return <div>{children}</div>;
  }),
  AlertDialogContent: stand(dialog.AlertDialogContent, block),
  AlertDialogTitle: stand(dialog.AlertDialogTitle as ComponentType<Props>, block),
  AlertDialogDescription: stand(dialog.AlertDialogDescription as ComponentType<Props>, block),
  AlertDialogCancel: stand(dialog.AlertDialogCancel as ComponentType<Props>, ({ children, disabled }) => (
    <button type="button" disabled={disabled} onClick={() => requestClose?.(false)}>
      {children}
    </button>
  )),
}));

const { act, useState } = await import("react");
const { createRoot } = await import("react-dom/client");
const { PURGE_POLL_LIMIT_MS, StorageModePanel } = await import("../src/components/dashboard/storage-mode");
const { settleStepUp } = await import("../src/lib/step-up");
type View = import("../src/server/gateway").StorageModeView;

const FULL: View = { mode: "full", purge: "done", canChange: true };
const RELAY: View = { mode: "relay", purge: "done", canChange: true };
const ok = (data: unknown) => async () => ({ ok: true, data });
const NO_WEBHOOK = "Not every number has a webhook.";

let unmount: (() => void) | null = null;

beforeEach(() => {
  calls = [];
  stubs = {
    getStorageMode: ok(FULL),
    previewStorageMode: ok({ scheduledSends: 3, runningBroadcasts: 1, noWebhook: false }),
    setStorageMode: ok({ mode: "relay", purge: "done" }),
  };
});

afterEach(() => {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
  clock?.restore();
  clock = null;
});

afterAll(async () => {
  stubs = { ...real };
  plain = false;
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

/** The panel under a parent that re-reads the mode, as the root does. */
async function panel(initial: View | null, reread: () => View | null = () => initial) {
  let changes = 0;
  /** The root reloaded by something else: a focus, a step-up, another tab. */
  let reload: (next: { state: View | null; organizationId?: string }) => void = () => {};
  function Host() {
    const [state, setState] = useState(initial);
    const [organizationId, setOrganizationId] = useState("org-a");
    reload = (next) => {
      setState(next.state);
      if (next.organizationId) setOrganizationId(next.organizationId);
    };
    return (
      <StorageModePanel
        state={state}
        organizationId={organizationId}
        onChanged={() => {
          changes++;
          setState(reread());
        }}
      />
    );
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<Host />));
  unmount = () => root.unmount();
  return { changes: () => changes, reload: (state: View | null, organizationId?: string) => act(async () => reload({ state, organizationId })) };
}

const text = () => document.body.textContent ?? "";
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label);
async function press(label: string) {
  const found = button(label);
  if (!found) throw new Error(`no button "${label}" in: ${text()}`);
  await act(async () => found.click());
}
const sets = () => calls.filter(([name]) => name === "setStorageMode").map(([, input]) => input);

describe("turning relay-only on", () => {
  test("the confirmation says what goes, with the preview's counts, and nothing changes before it", async () => {
    const { changes } = await panel(FULL, () => RELAY);
    expect(text()).toContain("Keeps conversations");
    await press("Turn on relay only");
    for (const line of [
      "Conversations, contacts, photos, voice notes and files kept in Eccos are deleted for good.",
      "3 pending scheduled sends are cancelled and 1 running broadcast stops.",
      "there are no conversations, scheduled sends or broadcasts in Eccos",
      "Messages still reach your webhook, and you can still send.",
      "Your numbers do not have to reconnect.",
    ]) {
      expect(text()).toContain(line);
    }
    expect(text()).not.toContain(NO_WEBHOOK);
    expect(sets()).toEqual([]);

    await press("Delete and turn on");
    expect(calls).toEqual([
      ["previewStorageMode", { data: { organizationId: "org-a" } }],
      ["setStorageMode", { data: { mode: "relay", organizationId: "org-a" } }],
    ]);
    expect(changes()).toBe(1);
    expect(text()).toContain("Relay only");
    expect(button("Delete and turn on")).toBeUndefined();
  });

  test("without a webhook it warns that messages would be kept nowhere, and does not promise they arrive", async () => {
    stubs.previewStorageMode = ok({ scheduledSends: 0, runningBroadcasts: 0, noWebhook: true });
    await panel(FULL);
    await press("Turn on relay only");
    expect(text()).toContain(NO_WEBHOOK);
    expect(text()).toContain("dropped about 72 hours after they arrive");
    expect(text()).not.toContain("Messages still reach your webhook");
  });

  test("a preview that fails cannot be confirmed blind, and can be tried again", async () => {
    stubs.previewStorageMode = async () => ({ ok: false, kind: "unreachable", error: "internal" });
    await panel(FULL);
    await press("Turn on relay only");
    expect(text()).toContain("Could not check what would stop.");
    expect(button("Delete and turn on")).toBeUndefined();
    stubs.previewStorageMode = ok({ scheduledSends: 0, runningBroadcasts: 0, noWebhook: false });
    await press("Try again");
    expect(button("Delete and turn on")?.disabled).toBe(false);
  });

  test("a stale step-up asks for the code inside the dialog, then the change goes through", async () => {
    let attempts = 0;
    stubs.setStorageMode = async () =>
      ++attempts === 1
        ? { ok: false, kind: "forbidden", reason: "reauth-required", error: "step-up required" }
        : { ok: true, data: { mode: "relay", purge: "done" } };
    const { changes } = await panel(FULL, () => RELAY);
    await press("Turn on relay only");
    await press("Delete and turn on");
    expect(attempts).toBe(1);
    expect(changes()).toBe(0);
    expect(button("Turning on…")?.disabled).toBe(true);
    await act(async () => settleStepUp(true));
    expect(attempts).toBe(2);
    expect(changes()).toBe(1);
  });

  test("a failed change stays on the dialog, in the console's words", async () => {
    stubs.setStorageMode = async () => ({ ok: false, kind: "unreachable", error: "internal error; reference = 7f3a" });
    const { changes } = await panel(FULL);
    await press("Turn on relay only");
    await press("Delete and turn on");
    expect(text()).toContain("Could not confirm the change. Please try again.");
    expect(text()).not.toContain("7f3a");
    // Read again, since the change may have gone through: here it had not.
    expect(changes()).toBe(1);
    expect(button("Delete and turn on")?.disabled).toBe(false);
  });

  test.each([
    ["a failure", async () => ({ ok: false, kind: "unreachable", error: "lost" })],
    ["a dropped connection", async () => Promise.reject(new Error("lost"))],
  ])("%s after the mode has changed shows the new mode, not the old one", async (_name, answer) => {
    stubs.setStorageMode = answer;
    await panel(FULL, () => RELAY);
    await press("Turn on relay only");
    await press("Delete and turn on");
    expect(text()).toContain("Relay only");
    expect(button("Keep conversations again")).toBeDefined();
    expect(button("Cancel")).toBeUndefined();
  });

  test("Cancel closes it and changes nothing", async () => {
    await panel(FULL);
    await press("Turn on relay only");
    await press("Cancel");
    expect(button("Delete and turn on")).toBeUndefined();
    expect(button("Turn on relay only")).toBeDefined();
    expect(sets()).toEqual([]);
  });

  test("a session moved to another workspace is refused in the dialog's words, before and after the counts", async () => {
    const moved = async () => ({ ok: false, kind: "forbidden", reason: "workspace-changed", error: "moved" });
    stubs.setStorageMode = moved;
    const { changes } = await panel(FULL);
    await press("Turn on relay only");
    await press("Delete and turn on");
    expect(text()).toContain("You switched workspace in another tab. Reload this page.");
    expect(changes()).toBe(0);
    await press("Cancel");

    stubs.previewStorageMode = moved;
    await press("Turn on relay only");
    expect(text()).toContain("You switched workspace in another tab. Reload this page.");
    expect(button("Delete and turn on")).toBeUndefined();
    expect(button("Try again")).toBeUndefined();
  });

  test("the root reloading on another workspace does not move the open dialog to it", async () => {
    const { reload } = await panel(FULL);
    await press("Turn on relay only");
    await reload(FULL, "org-b");
    await press("Delete and turn on");
    expect(sets()).toEqual([{ data: { mode: "relay", organizationId: "org-a" } }]);
  });

  test("a read of the mode that fails during the step-up keeps the dialog, and the change goes through", async () => {
    let attempts = 0;
    stubs.setStorageMode = async () =>
      ++attempts === 1
        ? { ok: false, kind: "forbidden", reason: "reauth-required", error: "step-up required" }
        : { ok: true, data: { mode: "relay", purge: "done" } };
    const { reload } = await panel(FULL, () => RELAY);
    await press("Turn on relay only");
    await press("Delete and turn on");
    await reload(null);
    expect(button("Turning on…")).toBeDefined();
    await act(async () => settleStepUp(true));
    expect(attempts).toBe(2);
    expect(text()).toContain("Relay only");
  });

  test("another owner turning it on meanwhile closes the dialog instead of turning it round, for good", async () => {
    const { reload } = await panel(FULL);
    await press("Turn on relay only");
    await reload(RELAY);
    expect(text()).not.toContain("Eccos stores conversations again from this moment.");
    expect(button("Cancel")).toBeUndefined();
    await reload(FULL);
    expect(button("Cancel")).toBeUndefined();
    expect(sets()).toEqual([]);
  });
});

test("turning it off says what does not come back, and reads no preview", async () => {
  await panel(RELAY, () => FULL);
  await press("Keep conversations again");
  expect(text()).toContain("Eccos stores conversations again from this moment.");
  expect(text()).toContain("Nothing deleted comes back, the history imported from the WhatsApp Business app included.");
  await press("Keep conversations");
  expect(calls).toEqual([["setStorageMode", { data: { mode: "full", organizationId: "org-a" } }]]);
  expect(text()).toContain("Keeps conversations");
});

test("turning it off while the workspace handles health data with a longer window says what to change first", async () => {
  stubs.setStorageMode = async () => ({ ok: false, kind: "forbidden", code: HEALTH_DATA_LIMIT, error: HEALTH_DATA_LIMIT });
  await panel(RELAY);
  await press("Keep conversations again");
  await press("Keep conversations");
  expect(text()).toContain("Choose a window of 90 days or less in Conversation history first.");
  expect(text()).not.toContain(HEALTH_DATA_LIMIT);
  expect(text()).toContain("Relay only");
});

/** The panel's timers, moved by hand. Bun's fake timers can put the event loop to sleep inside `act` on Linux. */
let clock: { now: number; timers: { at: number; run: () => void }[]; restore: () => void } | null = null;

function holdTimers(): void {
  const { setTimeout, clearTimeout } = globalThis;
  const held: NonNullable<typeof clock> = {
    now: 0,
    timers: [],
    restore: () => void Object.assign(globalThis, { setTimeout, clearTimeout }),
  };
  clock = held;
  Object.assign(globalThis, {
    setTimeout: (run: () => void, ms = 0) => {
      // Shorter ones are the test tools' own.
      if (ms < 1_000) return setTimeout(run, ms);
      const timer = { at: held.now + ms, run };
      held.timers.push(timer);
      return timer;
    },
    clearTimeout: (timer: never) => {
      const at = held.timers.indexOf(timer);
      if (at >= 0) held.timers.splice(at, 1);
      else clearTimeout(timer);
    },
  });
}

/** Runs what falls due within `ms`, in order, letting each read settle before the next. */
async function wait(ms = 10_000) {
  await act(async () => {
    const held = clock!;
    const until = held.now + ms;
    for (;;) {
      const next = held.timers.filter(({ at }) => at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      held.timers.splice(held.timers.indexOf(next), 1);
      held.now = next.at;
      next.run();
      for (let i = 0; i < 10; i++) await Promise.resolve();
    }
    held.now = until;
  });
}

const PENDING: View = { ...RELAY, purge: "pending" };

test("a deletion that outlasts the wait is said to go on in the background, and can be checked again", async () => {
  holdTimers();
  let stored = PENDING;
  stubs.getStorageMode = async () => ({ ok: true, data: stored });
  await panel(PENDING, () => stored);
  await wait(PURGE_POLL_LIMIT_MS);
  expect(text()).toContain("it goes on in the background");
  expect(text()).not.toContain("Deletion under way");
  const reads = calls.length;
  await wait(60_000);
  expect(calls.length).toBe(reads);

  await press("Check again");
  expect(text()).toContain("Deletion under way");
  expect(calls.length).toBeGreaterThan(reads);
  stored = RELAY;
  await wait();
  expect(text()).toContain("What Eccos kept before is deleted.");
  expect(button("Check again")).toBeUndefined();
});

test.each([
  ["a refused read", async () => ({ ok: false, kind: "unreachable", error: "down" })],
  ["a dropped one", async () => Promise.reject(new Error("offline"))],
])("%s of the deletion says so, and can be tried again", async (_name, answer) => {
  holdTimers();
  stubs.getStorageMode = answer;
  await panel(PENDING, () => RELAY);
  await wait();
  expect(text()).toContain("Could not check whether the deletion has finished.");
  stubs.getStorageMode = ok(RELAY);
  await press("Check again");
  await wait();
  expect(text()).toContain("What Eccos kept before is deleted.");
});

test("a deletion under way is re-read until it is done, with no reload", async () => {
  holdTimers();
  let stored = PENDING;
  stubs.getStorageMode = async () => ({ ok: true, data: stored });
  const { changes } = await panel(PENDING, () => stored);
  expect(text()).toContain("Deletion under way");
  await wait();
  expect(changes()).toBe(0);
  expect(text()).toContain("Deletion under way");

  stored = RELAY;
  await wait();
  expect(text()).not.toContain("Deletion under way");
  expect(text()).toContain("What Eccos kept before is deleted.");
  const reads = calls.length;
  await wait();
  expect(calls.length).toBe(reads);
});

test("a role that may not change it sees the mode and no control", async () => {
  await panel({ ...RELAY, canChange: false });
  expect(text()).toContain("Relay only");
  expect(text()).toContain("Only an owner of this workspace can change this.");
  expect(document.querySelectorAll("button")).toHaveLength(0);
});

test("a mode that could not be read says so and is read again", async () => {
  await panel(null, () => FULL);
  expect(text()).toContain("Could not read the storage mode.");
  await press("Try again");
  expect(text()).toContain("Keeps conversations");
});
