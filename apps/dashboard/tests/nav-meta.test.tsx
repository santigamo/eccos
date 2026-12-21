import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { META_BUSINESS_SETTINGS, whatsappManagerUrl } from "../src/lib/meta-links";

/** The sidebar's doors into Meta: shown once a WABA exists; WhatsApp Manager follows the selected WABA, both open in a new tab. */

let loaderData: unknown;
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({ ...routerModule, useLoaderData: () => loaderData }));

const { NavMeta } = await import("../src/components/blocks/app-shell-7/components/nav-meta");
const { SidebarProvider } = await import("../src/components/ui/sidebar");

function render(data: unknown) {
  loaderData = data;
  return renderToStaticMarkup(
    <SidebarProvider>
      <NavMeta />
    </SidebarProvider>,
  );
}

const MANAGER = "https://business.facebook.com/latest/whatsapp_manager/phone_numbers/";

describe("whatsappManagerUrl", () => {
  test("opens the given WABA, or Meta's default without one", () => {
    expect(whatsappManagerUrl("123")).toBe(`${MANAGER}?asset_id=123`);
    expect(whatsappManagerUrl(null)).toBe(MANAGER);
  });
});

describe("NavMeta", () => {
  test("WhatsApp Manager opens the selected WABA", () => {
    const html = render({ ok: true, data: { stage: "ready", scope: { selectedWabaId: "waba-b" } } });
    expect(html).toContain(`href="${MANAGER}?asset_id=waba-b"`);
    expect(html).toContain(`href="${META_BUSINESS_SETTINGS}"`);
    expect(html.match(/target="_blank"/g)?.length).toBe(2);
  });

  test("with a WABA but no selection yet, both links show and Manager opens Meta's default", () => {
    const html = render({ ok: true, data: { stage: "account-ready", resources: { wabas: [{ wabaId: "waba-a" }] } } });
    expect(html).toContain(`href="${MANAGER}"`);
    expect(html).toContain(`href="${META_BUSINESS_SETTINGS}"`);
  });

  test("is hidden until the workspace has a WhatsApp account", () => {
    for (const data of [{ ok: true, data: { stage: "account-ready", resources: { wabas: [] } } }, { ok: false }]) {
      expect(render(data)).not.toContain("<a ");
    }
  });
});
