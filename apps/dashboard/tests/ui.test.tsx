import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { Page, StatusTag, Time } from "../src/ui";
import { LocaleProvider, TimeZoneProvider } from "../src/i18n/context";

/**
 * Lightweight render smoke tests for the primitives every operator view is
 * built from (`Page`, `StatusTag`). The "Gateway unreachable" card every view
 * falls back to is covered through `FailureView` in `tests/failure-view.test.tsx`
 * (and its data-layer side in `tests/gateway.test.ts`).
 *
 * These use React's own `react-dom/server` (`renderToStaticMarkup`), which
 * needs no DOM — it produces an HTML string directly, so no jsdom / Testing
 * Library dependency is required. `react` and `react-dom` are already direct
 * dependencies of this package.
 *
 * What's intentionally NOT covered here: rendering the actual route
 * components (`StatusPage`, `DeliveriesPage`, …). Those call
 * `Route.useLoaderData()` / `Route.useNavigate()`, which require a live
 * TanStack Router context (a matching route tree + router instance) around
 * them — wiring that up is real integration-test infrastructure, not a
 * lightweight smoke test, and isn't attempted here. The per-view *data path*
 * each of those components renders from (reachable vs. unreachable gateway)
 * is fully covered in `tests/gateway.test.ts`; full page rendering (and
 * anything visual) is left to the manual QA checklist
 * (`docs/ui-qa-checklist.md`) and the planned automated visual-regression
 * follow-up noted there.
 */

describe("Page (shared page shell, all views)", () => {
  test("renders the title, optional actions, and children without crashing", () => {
    const html = renderToStaticMarkup(
      <Page title="Deliveries" actions={<button type="button">Retry</button>}>
        <div>row content</div>
      </Page>,
    );
    expect(html).toContain("Deliveries");
    expect(html).toContain("Retry");
    expect(html).toContain("row content");
  });

  test("fill takes the shell's height instead of at least it, and only when asked", () => {
    const filled = renderToStaticMarkup(<Page title="Conversations" fill>{null}</Page>);
    expect(filled.startsWith('<div class="flex min-h-0 flex-1 flex-col">')).toBe(true);
    const plain = renderToStaticMarkup(<Page title="Events">{null}</Page>);
    expect(plain.startsWith('<div class="flex min-h-full flex-col">')).toBe(true);
  });
});

describe("StatusTag (the status column on every log and table)", () => {
  test("the forward hop's own words carry their tones", () => {
    // `forwarded` is success, `held` and `retrying` are amber (a state with
    // something to do about it), and `queued` is NEUTRAL — it is the ordinary
    // state of a healthy queue for a few seconds, and colouring it would fire
    // on every well-behaved gateway (data rule 1).
    expect(renderToStaticMarkup(<StatusTag status="forwarded" />)).toContain("--tag-live-bg");
    expect(renderToStaticMarkup(<StatusTag status="held" />)).toContain("bg-warning/12");
    expect(renderToStaticMarkup(<StatusTag status="queued" />)).toContain("--tag-soon-bg");
  });

  test("a counted label takes the tone of its state word", () => {
    // `retrying 2/6` is one tag because the ratio IS the reading — 5/6 is one
    // attempt from terminal and 1/6 is noise. Without the first-word lookup it
    // would miss the map and fall back to neutral, losing the amber it was
    // written for.
    const html = renderToStaticMarkup(<StatusTag status="retrying 2/6" />);
    expect(html).toContain("retrying 2/6");
    expect(html).toContain("bg-warning/12");
  });
});

describe("Time (every timestamp the console shows)", () => {
  const AT = Date.UTC(2026, 11, 14, 10, 42, 5);
  const render = (node: ReactNode, zone: string | null = null, locale: "en" | "es" = "en") =>
    renderToStaticMarkup(
      <LocaleProvider initial={locale}>
        <TimeZoneProvider initial={zone}>{node}</TimeZoneProvider>
      </LocaleProvider>,
    );

  test("reads in the viewer's zone and language, the exact UTC instant on hover", () => {
    const html = render(<Time at={AT} seconds />, "Europe/Madrid", "es");
    expect(html).toContain('dateTime="2026-12-14T10:42:05Z"');
    expect(html).toContain('title="2026-12-14T10:42:05Z"');
    expect(html).toContain(">14 dic 2026, 11:42:05<");
  });

  test("a first visit, with no zone yet, reads in UTC", () => {
    expect(render(<Time at={AT} />)).toContain(">14 Dec 2026 at 10:42<");
    expect(render(<Time at={AT} dateOnly />, "America/Sao_Paulo")).toContain(">14 Dec 2026<");
  });

  test("falls back to an em dash for null/undefined/garbage", () => {
    expect(render(<Time at={null} />)).toBe("—");
    expect(render(<Time at={undefined} />)).toBe("—");
    expect(render(<Time at="not-a-number" />)).toBe("—");
  });
});
