import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { HEALTH_DATA_LIMIT } from "@eccos/gateway-contract/health-data";
import type { ComponentType, ReactNode } from "react";
import type { HealthDataView, MembersWithoutTwoFactor } from "../src/server/gateway";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** The health data question in a real DOM: who is asked, what a yes asks for, and what each answer sends. */

GlobalRegistrator.register({ url: "http://localhost:3000/settings" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  useRouter: () => ({ invalidate: async () => {} }),
  Link: ({ to, hash, children }: { to: string; hash?: string; children: ReactNode }) => <a href={`${to}#${hash}`}>{children}</a>,
}));

const gateway = { ...(await import("../src/server/gateway")) };
type Answer = (input: unknown) => Promise<unknown>;
// Mocks are process-global: later files must get the real parts back.
let live = true;
let reply: Answer;
let sent: unknown[] = [];
mock.module("../src/server/gateway", () => ({
  ...gateway,
  ...Object.fromEntries(
    (["setHealthData", "setConversationRetention"] as const).map((name) => [
      name,
      (input: unknown) => {
        if (!live) return (gateway[name] as unknown as Answer)(input);
        sent.push((input as { data: unknown }).data);
        return reply(input);
      },
    ]),
  ),
}));

// Base UI opens no portal when an earlier file loaded it without a DOM: here the dialog and the picker are plain.
type Props = { children?: ReactNode };
const stand = <P extends object>(Real: unknown, Plain: ComponentType<P>) => {
  const Part = Real as ComponentType<P>;
  return (props: P) => (live ? <Plain {...props} /> : <Part {...props} />);
};
const block = ({ children }: Props) => <div>{children}</div>;
const dialog = { ...(await import("../src/components/ui/dialog")) };
mock.module("../src/components/ui/dialog", () => ({
  ...dialog,
  Dialog: stand(dialog.Dialog, block),
  DialogContent: stand<Props>(dialog.DialogContent, ({ children }) => <section data-dialog>{children}</section>),
  DialogTitle: stand(dialog.DialogTitle, block),
  DialogDescription: stand(dialog.DialogDescription, block),
}));
const select = { ...(await import("../src/components/ui/select")) };
type SelectProps = Props & { value?: string; onValueChange?: (value: string) => void };
mock.module("../src/components/ui/select", () => ({
  ...select,
  Select: stand<SelectProps>(select.Select, ({ value, onValueChange, children }) => (
    <select value={value} onChange={(event) => onValueChange?.(event.target.value)}>
      {children}
    </select>
  )),
  SelectTrigger: stand<Props>(select.SelectTrigger, () => null),
  SelectValue: stand<Props>(select.SelectValue, () => null),
  SelectContent: stand<Props>(select.SelectContent, ({ children }) => children),
  SelectItem: stand<Props & { value: string }>(select.SelectItem, ({ value, children }) => <option value={value}>{children}</option>),
}));

const { act, useState } = await import("react");
const { createRoot } = await import("react-dom/client");
const { HealthDataPanel } = await import("../src/components/dashboard/health-data");
const { ConversationRetentionPanel } = await import("../src/components/dashboard/conversation-retention");
const { HealthDataNotice } = await import("../src/components/dashboard/health-data-notice");
const { asksHealthData } = await import("../src/lib/health-data");
const { settleStepUp } = await import("../src/lib/step-up");
const { en } = await import("../src/messages/health-data/en");
const { en: settingsEn } = await import("../src/messages/settings/en");

const UNANSWERED: HealthDataView = { healthNumber: true, answer: null, needsWindow: true, canAnswer: true, viewer: "user-1" };
const answered = (handles: boolean, over: Partial<HealthDataView> = {}): HealthDataView => ({ ...UNANSWERED, answer: { handles, at: 1 }, needsWindow: false, ...over });
const LIMIT = { ok: false, kind: "forbidden", code: HEALTH_DATA_LIMIT, error: HEALTH_DATA_LIMIT };

let unmount: (() => void) | null = null;

beforeEach(() => {
  sent = [];
  reply = async () => ({ ok: true, data: { retentionDays: 30 } });
  window.localStorage.clear();
});

function leave() {
  act(() => unmount?.());
  unmount = null;
  document.body.innerHTML = "";
}
afterEach(leave);

afterAll(async () => {
  live = false;
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

async function render(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(node));
  unmount = () => root.unmount();
}

/** The panel under a parent that re-reads the answer, as the root does. */
async function panel(initial: HealthDataView, reread: () => HealthDataView = () => initial, members?: MembersWithoutTwoFactor) {
  let changes = 0;
  function Host() {
    const [view, setView] = useState(initial);
    return (
      <HealthDataPanel
        view={view}
        organizationId="org-a"
        members={members && { ok: true, data: members }}
        onChanged={() => {
          changes++;
          setView(reread());
        }}
      />
    );
  }
  await render(<Host />);
  return { changes: () => changes };
}

const text = () => document.body.textContent ?? "";
const open = () => document.querySelector("[data-dialog]") !== null;
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label);
async function press(label: string) {
  const found = button(label);
  if (!found) throw new Error(`no button "${label}" in: ${text()}`);
  await act(async () => found.click());
}
const picker = () => document.querySelector("select");
async function choose(value: string) {
  await act(async () => {
    const field = picker()!;
    field.value = value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("the notice", () => {
  test.each<[string, boolean, HealthDataView | null | undefined]>([
    ["an owner with a health number and no answer", true, UNANSWERED],
    ["an owner without a health number", false, { ...UNANSWERED, healthNumber: false }],
    ["any other role", false, { ...UNANSWERED, canAnswer: false }],
    ["an owner who said yes", false, answered(true)],
    ["an owner who said no", false, answered(false)],
    ["a read that failed, or an older gateway", false, null],
    ["no account yet", false, undefined],
  ])("%s: shown %p", (_name, asked, view) => {
    expect(asksHealthData(view)).toBe(asked);
  });

  test("asks in one plain sentence what is not regular, and leads to the answer", async () => {
    await render(<HealthDataNotice viewer="user-1" organizationId="org-a" />);
    for (const line of [en.question, en.notice.reason, en.notRegular]) expect(text()).toContain(line);
    expect(document.querySelector("a")?.getAttribute("href")).toBe("/settings#health-data");
    expect(open()).toBe(false);
  });

  test("dismissed, it stays away for that person in that workspace only", async () => {
    await render(<HealthDataNotice viewer="user-1" organizationId="org-a" />);
    await press(en.notice.dismiss);
    expect(text()).toBe("");
    const shown = async (viewer: string, organizationId: string) => {
      leave();
      await render(<HealthDataNotice viewer={viewer} organizationId={organizationId} />);
      return text() !== "";
    };
    expect(await shown("user-1", "org-a")).toBe(false);
    expect(await shown("user-2", "org-a")).toBe(true);
    expect(await shown("user-1", "org-b")).toBe(true);
  });
});

describe("answering yes", () => {
  test("with a longer window it asks for one, 30 preselected, says what is deleted, and sends nothing before the confirmation", async () => {
    const { changes } = await panel(UNANSWERED, () => answered(true));
    await press(en.panel.answerYes);
    expect(picker()?.value).toBe("30");
    expect([...document.querySelectorAll("option")].map((o) => o.value)).toEqual(["30", "60", "90"]);
    expect(text()).toContain("Delete after 30 days (recommended)");
    for (const line of [settingsEn.retention.olderDeleted, en.dialog.forGood, en.dialog.disclaimer]) expect(text()).toContain(line);
    expect(sent).toEqual([]);

    await choose("60");
    await press(en.dialog.confirmDelete);
    expect(sent).toEqual([{ handles: true, days: 60, organizationId: "org-a" }]);
    expect(changes()).toBe(1);
    expect(open()).toBe(false);
    expect(text()).toContain(en.panel.whileYes);
  });

  test("with a window within the limit, or in relay-only, it asks for none and speaks of no deletion", async () => {
    await panel({ ...UNANSWERED, needsWindow: false });
    await press(en.panel.answerYes);
    expect(picker()).toBeNull();
    expect(text()).not.toContain(en.dialog.forGood);
    await press(en.dialog.confirm);
    expect(sent).toEqual([{ handles: true, days: null, organizationId: "org-a" }]);
  });

  test("Cancel sends nothing", async () => {
    await panel(UNANSWERED);
    await press(en.panel.answerYes);
    await press(en.dialog.cancel);
    expect(open()).toBe(false);
    expect(sent).toEqual([]);
  });

  test("a window that grew meanwhile brings the picker instead of the gateway's code", async () => {
    reply = async () => LIMIT;
    await panel({ ...UNANSWERED, needsWindow: false }, () => UNANSWERED);
    await press(en.panel.answerYes);
    await press(en.dialog.confirm);
    expect(text()).toContain(en.limit.answer);
    expect(text()).not.toContain(HEALTH_DATA_LIMIT);
    expect(picker()?.value).toBe("30");
  });

  test("a stale step-up asks for the code, then the same answer goes through", async () => {
    reply = async () => (sent.length === 1 ? { ok: false, kind: "forbidden", reason: "reauth-required", error: "step-up" } : { ok: true, data: { retentionDays: 30 } });
    await panel(UNANSWERED, () => answered(true));
    await press(en.panel.answerYes);
    await press(en.dialog.confirmDelete);
    expect(open()).toBe(true);
    await act(async () => settleStepUp(true));
    expect(sent).toEqual([
      { handles: true, days: 30, organizationId: "org-a" },
      { handles: true, days: 30, organizationId: "org-a" },
    ]);
    expect(open()).toBe(false);
  });

  test("a lost reply reads the answer again, and says it could not confirm while there is none", async () => {
    reply = async () => Promise.reject(new Error("lost 7f3a"));
    const { changes } = await panel(UNANSWERED);
    await press(en.panel.answerYes);
    await press(en.dialog.confirmDelete);
    expect(changes()).toBe(1);
    expect(text()).toContain(en.panel.failed);
    expect(text()).not.toContain("7f3a");
  });

  test("a lost reply whose answer was saved closes the dialog without an error", async () => {
    reply = async () => Promise.reject(new Error("lost"));
    await panel(UNANSWERED, () => answered(true));
    await press(en.panel.answerYes);
    await press(en.dialog.confirmDelete);
    expect(open()).toBe(false);
    expect(text()).not.toContain(en.panel.failed);
  });
});

describe("answering no", () => {
  test.each([
    ["the first time", UNANSWERED, en.panel.answerNo],
    ["after a yes", answered(true), en.panel.changeToNo],
  ])("%s sends no window and opens no dialog", async (_name, view, label) => {
    await panel(view, () => answered(false));
    await press(label);
    expect(sent).toEqual([{ handles: false, days: null, organizationId: "org-a" }]);
    expect(open()).toBe(false);
    expect(button(en.panel.changeToYes)).toBeDefined();
  });
});

test("a two-factor list of another workspace is not shown as this one's, and both are read again once", async () => {
  const { changes } = await panel(answered(true), undefined, { organizationId: "org-b", members: [] });
  expect(text()).not.toContain(en.members.none);
  expect(changes()).toBe(1);
  leave();
  const same = await panel(answered(true), undefined, { organizationId: "org-a", members: [] });
  expect(text()).toContain(en.members.none);
  expect(same.changes()).toBe(0);
});

test("a history window names the workspace on screen, and again after the step-up", async () => {
  reply = async () => (sent.length === 1 ? { ok: false, kind: "forbidden", reason: "reauth-required", error: "step-up" } : { ok: true, data: 30 });
  const { StepUpSheet } = await import("../src/components/dashboard/step-up-sheet");
  await render(
    <>
      <ConversationRetentionPanel retention={{ ok: true, data: null }} organizationId="org-a" relay limited />
      <StepUpSheet />
    </>,
  );
  await choose("30");
  await press(settingsEn.retention.save);
  await act(async () => settleStepUp(true));
  expect(sent).toEqual([
    { days: 30, organizationId: "org-a" },
    { days: 30, organizationId: "org-a" },
  ]);
});

test("a role that may not answer sees the state and no control", async () => {
  await panel(answered(true, { canAnswer: false }));
  expect(text()).toContain(en.panel.ownerOnly);
  expect(document.querySelectorAll("button")).toHaveLength(0);
});
