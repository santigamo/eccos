import { createFileRoute, Link } from "@tanstack/react-router";
import { Page, INLINE_LINK } from "../ui";
import { getMcpServerUrl } from "../agent-access";
import { CopyButton } from "../components/dashboard/copy-button";
import { MCP_GUIDE_URL } from "../components/dashboard/connected-agents";
import { Row, Rows, SectionFrame, SectionsSkeleton, SettingsSection } from "../components/dashboard/settings-section";
import { useMessages } from "../i18n/context";
import { aiAgents } from "../messages/ai-agents";
import { CONFIG_STALE_MS } from "../lib/route-stale";

const SELF_HOST_GUIDE_URL = "https://github.com/santigamo/eccos/blob/main/docs/deployment.md#the-mcp-server-appsmcp";

const GUIDES = [
  { name: "Claude", path: "claude-ai" },
  { name: "ChatGPT", path: "chatgpt" },
  { name: "Muse", path: "muse" },
  { name: "Claude Code", path: "claude-code" },
  { name: "Codex", path: "codex" },
];

/** Using Eccos from an AI assistant over MCP. `requires: "none"`: an agent can connect the first number. */
export const Route = createFileRoute("/ai-agents")({
  staleTime: CONFIG_STALE_MS,
  loader: () => getMcpServerUrl(),
  component: AiAgentsPage,
  pendingComponent: AiAgentsPending,
});

function AiAgentsPending() {
  const m = useMessages(aiAgents).page;
  return (
    <Page title={m.title} kicker={m.kicker} intro={m.intro}>
      <SectionsSkeleton heights={["h-32", "h-40"]} />
    </Page>
  );
}

function AiAgentsPage() {
  return <AiAgentsView serverUrl={Route.useLoaderData()} />;
}

/** The page itself, free of router data hooks (`tests/ai-agents-screen.test.tsx`). */
export function AiAgentsView({ serverUrl }: { serverUrl: string | null }) {
  const m = useMessages(aiAgents);
  return (
    <Page title={m.page.title} kicker={m.page.kicker} intro={m.page.intro}>
      <div className="flex flex-col gap-6">
        <SettingsSection id="server" title={m.server.title} description={m.server.description}>
          <SectionFrame flush>
            <Rows>
              {serverUrl ? (
                <Row label={m.server.label} action={<CopyButton value={serverUrl} labels={m.server.copy} variant="outline" size="sm" />}>
                  <span className="font-mono text-xs font-normal break-all">{serverUrl}</span>
                </Row>
              ) : (
                <Row label={m.server.label}>
                  <span className="font-normal text-muted-foreground">
                    {m.server.missing}{" "}
                    <a href={SELF_HOST_GUIDE_URL} target="_blank" rel="noreferrer" className={INLINE_LINK}>
                      {m.server.selfHost}
                    </a>
                  </span>
                </Row>
              )}
              <Row label={m.server.guides}>
                <span className="flex flex-wrap gap-x-4 gap-y-1 font-normal">
                  {GUIDES.map((guide) => (
                    <a key={guide.path} href={`${MCP_GUIDE_URL}/${guide.path}`} target="_blank" rel="noreferrer" className={INLINE_LINK}>
                      {guide.name}
                    </a>
                  ))}
                  <a href={MCP_GUIDE_URL} target="_blank" rel="noreferrer" className={INLINE_LINK}>
                    {m.server.overview}
                  </a>
                </span>
              </Row>
            </Rows>
          </SectionFrame>
        </SettingsSection>

        <SettingsSection id="prompt" title={m.prompt.title} description={m.prompt.description}>
          <SectionFrame>
            <p className="m-0 max-w-prose text-sm text-pretty text-foreground">{m.prompt.text}</p>
            <CopyButton value={m.prompt.text} labels={m.prompt.copy} variant="outline" size="sm" className="mt-4" />
          </SectionFrame>
        </SettingsSection>

        <SettingsSection id="connected" title={m.connected.title} description={m.connected.description}>
          <Link to="/settings" hash="connected-agents" className={`text-sm ${INLINE_LINK}`}>
            {m.connected.open}
          </Link>
        </SettingsSection>
      </div>
    </Page>
  );
}
