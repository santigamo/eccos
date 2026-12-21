import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LOCALES } from "../src/i18n/locales";
import { shell } from "../src/messages/shell";

/**
 * The sidebar's AI card (`nav-mcp.tsx`): one titled region, one door to
 * /ai-agents, a named Hide, and copy short enough to sit on one line each.
 * The router is stubbed as in `nav-setup.test.tsx`, spread so later files keep its exports.
 */

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; children: React.ReactNode; className?: string }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
  useSearch: () => ({}),
}));

const { NavMcp } = await import("../src/components/blocks/app-shell-7/components/nav-mcp");

describe("NavMcp card", () => {
  const html = renderToStaticMarkup(<NavMcp />);

  test("is a named region with a title, one line and one door to /ai-agents", () => {
    expect(html).toMatch(/^<section aria-label="AI assistants"/);
    expect(html).toContain("Use Eccos from your AI");
    expect(html).toContain("Claude, ChatGPT, Muse and more");
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toMatch(/<a href="\/ai-agents"[^>]*>Connect your AI/);
  });

  test("keeps a Hide control with an accessible name", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Hide"/);
  });

  test("stays out of the collapsed rail", () => {
    expect(html).toContain("in-data-[state=collapsed]:hidden");
  });

  // Inter at the card's sizes: 23 characters of title and 31 of line fill its 223px.
  test.each(LOCALES)("%s copy fits one line each, with no em dash", (locale) => {
    const { title, body, open } = shell[locale].mcp;
    expect(title.length).toBeLessThanOrEqual(23);
    expect(body.length).toBeLessThanOrEqual(31);
    expect(open.length).toBeLessThanOrEqual(20);
    expect(`${title}${body}${open}`).not.toContain("—");
  });
});
