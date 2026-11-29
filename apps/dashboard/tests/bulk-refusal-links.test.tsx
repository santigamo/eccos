import { describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** A broadcast or scheduled send refused for the number opens that number's Test sending sheet. */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; search?: Record<string, string>; children: ReactNode }) => (
    <a href={`${props.to}?${new URLSearchParams(props.search ?? {})}`}>{props.children}</a>
  ),
}));

const { FailureNote } = await import("../src/components/broadcasts/new-broadcast");
const { NoticeBody } = await import("../src/components/templates/send-test-sheet");
const { broadcastFailureCopy } = await import("../src/lib/broadcast-failure");
const { scheduleFailureCopy } = await import("../src/lib/schedule-draft");

const context = { template: "offer (es)", sender: "+34 622 940 513", maxRunning: 5 };

describe("the 409 refusals lead to Test sending for the number", () => {
  test.each(["send_not_verified", "send_blocked"] as const)("a broadcast refused with %s", (code) => {
    const html = renderToStaticMarkup(
      <FailureNote
        failure={{ copy: broadcastFailureCopy({ code, detail: null }, context) }}
        template={{ name: "offer", language: "es" } as never}
        wabaParam="100"
        phoneNumberId="200"
        onEdit={() => {}}
        onRetry={() => {}}
        onReload={() => {}}
      />,
    );
    expect(html).toContain('href="/numbers?wabaId=100&amp;test=200"');
    expect(html).toContain("Open Numbers");
  });

  test("a scheduled send refused for the number", () => {
    const refused = scheduleFailureCopy({ code: "send_blocked", detail: null, phoneNumberId: "200" }, "offer (es)");
    expect(renderToStaticMarkup(<NoticeBody notice={{ ok: false, ...refused }} wabaId="100" />)).toContain(
      'href="/numbers?wabaId=100&amp;test=200"',
    );
    const other = scheduleFailureCopy({ code: "invalid_time", detail: null, phoneNumberId: "200" }, "offer (es)");
    expect(renderToStaticMarkup(<NoticeBody notice={{ ok: false, ...other }} wabaId="100" />)).not.toContain("/numbers");
  });
});
