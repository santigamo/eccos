import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, describe, expect, test } from "bun:test";

/** The Send at cell after hydration, in a real DOM (happy-dom): it reads in the browser's zone. */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { SendAtCell } = await import("../src/components/scheduled/send-at-cell");
const { localTime } = await import("../src/lib/send-at");
const { TimeZoneProvider } = await import("../src/i18n/context");
const { browserTimeZone } = await import("../src/i18n/time-zones");

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const SEND_AT = Date.UTC(2026, 10, 28, 8, 0, 0, 123);

async function text(status: "pending" | "sent"): Promise<string> {
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(
      <TimeZoneProvider initial={null}>
        <SendAtCell row={{ status, sendAt: SEND_AT, expiresAt: SEND_AT + 3_600_000 }} />
      </TimeZoneProvider>,
    ),);
  const out = host.textContent ?? "";
  await act(async () => root.unmount());
  return out;
}

describe("SendAtCell in the browser", () => {
  test("a pending row reads in the browser's zone, named, with its expiry", async () => {
    const at = localTime(SEND_AT, browserTimeZone());
    const out = await text("pending");
    expect(out).toContain(`${at.day}, ${at.clock} ${at.zone}`);
    expect(out).toContain("expires ");
    expect(out).not.toContain("Z");
  });

  test("an ended row reads the moment to the second, never ISO", async () => {
    const out = await text("sent");
    expect(out).toMatch(/^2[78] Nov 2026\D+\d{2}:\d{2}:00$/);
  });
});
