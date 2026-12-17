import { describe, expect, mock, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * Rendering contract for the add-number dialog's connect flow: the first-run
 * wizard (`components/connect-wizard/`) started at the path, unframed. Its
 * steps and guides are exercised in a DOM in `tests/connect-wizard.test.tsx`.
 * React's own `react-dom/server` needs no DOM.
 *
 * Importing it pulls in `src/server/gateway.ts`, which imports
 * `cloudflare:workers` (a virtual module that only exists inside the Workers
 * runtime) and `@tanstack/react-start`, hence the mocks BEFORE the import.
 */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const { ConnectWizard } = await import("../src/components/connect-wizard/connect-wizard");
const { AddNumberButton, FirstRunConnect, FirstRunNumbersView, NumbersView } = await import("../src/routes/numbers");
const ASK_AN_ADMIN = (await import("../src/messages/numbers/en")).en.page.askAnAdmin;

function render(): string {
  return renderToStaticMarkup(<ConnectWizard inDialog />);
}

describe("the add-number fork", () => {
  test("Embedded Signup is the only way in, and it offers exactly two paths", () => {
    // `featureType` rides in FB.login's extras, so which onboarding runs is
    // fixed before the popup opens and has to be the customer's choice.
    const html = render();
    expect(html).toContain("In WhatsApp Business");
    expect(html).toContain("s a new number");
    expect(html).not.toContain("access token");
    expect(html).not.toContain('type="password"');
  });

  test("the path that keeps the app is the default; the other warns when picked (connect-wizard.test)", () => {
    const html = render();
    expect(html).toContain("The app keeps working.");
    expect(html).toMatch(/aria-pressed="true"[^>]*>[\s\S]*?In WhatsApp Business/);
  });

  test("panels and buttons stay square", () => {
    const stripped = render()
      .replace(/rounded-none/g, "")
      .replace(/rounded-\([^)]*\)/g, "")
      .replace(/rounded-\[[^\]]*\]/g, "");
    expect(stripped).not.toMatch(/rounded-/);
  });

  test("no em dashes in visible UI copy", () => {
    expect(render()).not.toContain("—");
  });

  test("no frame of its own and no progress: the dialog is the frame", () => {
    const html = render();
    expect(html).not.toContain("sm:border-border sm:bg-card");
    expect(html).not.toContain("Step 1 of 4");
  });

  test("the cards wear interactive anatomy, not structural hairlines", () => {
    // A ghost control is a `--ghost-fill` body under a `--line-strong` edge,
    // and the edge turns green under the pointer.
    const html = render();
    expect(html).toContain("border-(--line-strong)");
    expect(html).toContain("bg-(--ghost-fill)");
    expect(html).toContain("hover:border-(--ghost-edge-hover)");
  });
});

describe("AddNumberButton", () => {
  test("closed: the page's primary action in the header", () => {
    // Moved from a ghost disclosure under the table to the `Page` header's
    // action slot: level with the title, top right, and in the primary
    // variant — the view's one solid button. The fork is not in the markup at
    // all until the button opens it.
    const html = renderToStaticMarkup(
      <AddNumberButton expanded={false} onToggle={() => {}} />,
    );
    expect(html).toContain("+ Add number");
    expect(html).toContain("bg-primary");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("Meta Embedded Signup");
  });

  test("open: the trigger STAYS, and says so", () => {
    // It used to render nothing while open, which is the defect this change
    // set started from: with the trigger gone and the panel offering no close,
    // the only ways out of /numbers were Meta's popup or leaving the page.
    // Behind a backdrop a visible trigger asks no "which one do I use?"
    // question, and Base UI needs it to restore focus to on close.
    const html = renderToStaticMarkup(
      <AddNumberButton expanded={true} onToggle={() => {}} />,
    );
    expect(html).toContain("+ Add number");
    expect(html).toContain('aria-expanded="true"');
  });

  test("a member who may not connect is told who can, and offered neither the fork nor the link", () => {
    const html = renderToStaticMarkup(<FirstRunConnect closed={false} billing={false} canConnect={false} />);
    expect(html).toContain(ASK_AN_ADMIN);
    expect(html).not.toContain("Meta Embedded Signup");
    expect(html).not.toContain("<button");
    const resources = { account: null, keys: [], wabas: [], phones: [] } as unknown as Parameters<typeof NumbersView>[0]["resources"];
    expect(renderToStaticMarkup(<NumbersView resources={resources} canConnect={false} />)).not.toContain(
      "Link for someone else",
    );
    expect(renderToStaticMarkup(<NumbersView resources={resources} />)).toContain("Link for someone else");
  });

  test("first run names the link for someone else and hides it while Meta's window is open", () => {
    expect(renderToStaticMarkup(<FirstRunNumbersView closed={false} />)).toContain("Link for someone else");
    expect(renderToStaticMarkup(<FirstRunNumbersView closed={false} busy />)).not.toContain("Link for someone else");
    expect(renderToStaticMarkup(<FirstRunNumbersView closed />)).not.toContain("Link for someone else");
    expect(renderToStaticMarkup(<FirstRunNumbersView closed={false} canConnect={false} />)).not.toContain(
      "Link for someone else",
    );
  });

  test("the button never points at the token route", () => {
    // Hard constraint from numbers.tsx: /numbers/attach-token stays unlinked
    // from this page, so the add-number affordance must not grow an "or
    // attach by token" line in either state.
    const collapsed = renderToStaticMarkup(
      <AddNumberButton expanded={false} onToggle={() => {}} />,
    );
    const expanded = renderToStaticMarkup(
      <AddNumberButton expanded={true} onToggle={() => {}} />,
    );
    expect(collapsed).not.toContain("token");
    expect(expanded).not.toContain("token");
  });
});
