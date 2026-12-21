import { describe, expect, mock, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { renderToStaticMarkup } from "react-dom/server";

/** The AI agents page (`routes/ai-agents.tsx`), rendered through `AiAgentsView`. */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

// SPREAD, not replaced: see the same note in tests/nav-setup.test.tsx.
const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; hash?: string; children: React.ReactNode; className?: string }) => (
    <a href={props.hash ? `${props.to}#${props.hash}` : props.to} className={props.className}>
      {props.children}
    </a>
  ),
}));

const { AiAgentsView } = await import("../src/routes/ai-agents");
const { LocaleProvider } = await import("../src/i18n/context");
const { en } = await import("../src/messages/ai-agents/en");
const { es } = await import("../src/messages/ai-agents/es");

describe("AiAgentsView", () => {
  const html = renderToStaticMarkup(<AiAgentsView serverUrl="https://mcp.eccos.chat/mcp" />);

  test("the server URL with a copy control, the guide per assistant, and the starter prompt", () => {
    expect(html).toContain("https://mcp.eccos.chat/mcp");
    for (const path of ["claude-ai", "chatgpt", "muse", "claude-code", "codex"]) {
      expect(html).toContain(`href="https://docs.eccos.chat/mcp/${path}"`);
    }
    expect(html).toContain('href="https://docs.eccos.chat/mcp"');
    expect(html).toContain(en.prompt.text);
    expect(html).toContain("Copy prompt");
    expect(html).toContain('href="/settings#connected-agents"');
  });

  test("a console without an MCP server points to the self-host guide instead of a URL", () => {
    const none = renderToStaticMarkup(<AiAgentsView serverUrl={null} />);
    expect(none).not.toContain("mcp.eccos.chat");
    expect(none).toContain("docs/deployment.md#the-mcp-server-appsmcp");
  });

  test("the prompt is in the reader's language", () => {
    const spanish = renderToStaticMarkup(
      <LocaleProvider initial="es">
        <AiAgentsView serverUrl="https://mcp.eccos.chat/mcp" />
      </LocaleProvider>,
    );
    expect(spanish).toContain("Agentes de IA");
    expect(spanish).toContain(es.prompt.text);
    expect(spanish).not.toContain(en.prompt.text);
  });
});
