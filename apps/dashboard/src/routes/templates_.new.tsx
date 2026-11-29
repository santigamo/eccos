import { createFileRoute } from "@tanstack/react-router";
import { AuthoringScreen } from "../components/templates/authoring-screen";
import { TemplateEditorPending } from "../components/templates/template-editor";
import { useMessages } from "../i18n/context";
import { CONFIG_STALE_MS } from "../lib/route-stale";
import { templates } from "../messages/templates";
import { normalizeSearchLanguage, normalizeSearchTemplateName, normalizeSearchWabaId } from "../lib/search";
import { listTemplates } from "../server/gateway";

type NewTemplateSearch = { wabaId?: string; from?: string; language?: string };

export const Route = createFileRoute("/templates_/new")({
  staleTime: CONFIG_STALE_MS,
  validateSearch: (search: Record<string, unknown>): NewTemplateSearch => ({
    wabaId: normalizeSearchWabaId(search.wabaId),
    from: normalizeSearchTemplateName(search.from),
    language: normalizeSearchLanguage(search.language),
  }),
  loaderDeps: ({ search }) => ({ wabaId: search.wabaId }),
  loader: ({ deps }) => listTemplates({ data: { wabaId: deps.wabaId } }),
  component: NewTemplatePage,
  pendingComponent: NewTemplatePending,
});

function NewTemplatePending() {
  return <TemplateEditorPending title={useMessages(templates).authoring.newTemplate} />;
}

function NewTemplatePage() {
  const result = Route.useLoaderData();
  const { wabaId, from, language } = Route.useSearch();
  const navigate = Route.useNavigate();
  const m = useMessages(templates);
  return (
    <AuthoringScreen
      key={from ?? "new"}
      result={result}
      title={m.authoring.newTemplate}
      mode="create"
      wabaParam={wabaId}
      from={from}
      language={language}
      onLanguage={(code) => navigate({ search: (prev) => ({ ...prev, language: code }), replace: true })}
    />
  );
}
