/**
 * The viewer's zone in a real DOM (happy-dom): the first render keeps the server's zone, so
 * hydration matches; then the browser's zone wins, goes to the cookie, and the root hears it.
 */

import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, describe, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://localhost:3000/" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { renderToStaticMarkup } = await import("react-dom/server");
const { TimeZoneProvider, useTimeZone } = await import("../src/i18n/context");
const { cookieTimeZone } = await import("../src/i18n/time-zones");

const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
const server = browser === "Pacific/Kiritimati" ? "UTC" : "Pacific/Kiritimati";

function Zone() {
  return <span>{useTimeZone()}</span>;
}

afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

describe("TimeZoneProvider", () => {
  test("renders the server's zone first, UTC on a first visit", () => {
    expect(renderToStaticMarkup(<TimeZoneProvider initial={server}><Zone /></TimeZoneProvider>)).toContain(server);
    expect(renderToStaticMarkup(<TimeZoneProvider initial={null}><Zone /></TimeZoneProvider>)).toContain("UTC");
  });

  test("then switches to the browser's zone, writes the cookie and reports it", async () => {
    const detected: string[] = [];
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<TimeZoneProvider initial={server} onDetect={(zone) => detected.push(zone)}><Zone /></TimeZoneProvider>));
    expect(host.textContent).toBe(browser);
    expect(cookieTimeZone(document.cookie)).toBe(browser);
    expect(detected).toEqual([browser]);
    act(() => root.unmount());
  });
});
