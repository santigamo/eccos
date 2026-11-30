import { useEffect, useState } from "react";
import { createFileRoute, useLoaderData, useRouter } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { MoreHorizontalIcon, SearchIcon } from "lucide-react";
import { useMessages } from "../i18n/context";
import { invalidatePage } from "../lib/invalidate";
import type { TemplatesCopy } from "../messages/templates/en";
import { templates as templatesMessages } from "../messages/templates";
import { GridEmptyState } from "../components/grid/empty-state";
import { GridPending } from "../components/grid/grid-pending";
import { LogGrid } from "../components/grid/log-grid";
import type { DataGridFeatures } from "../components/reui/data-grid/data-grid";
import { listTemplates } from "../server/gateway";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "../components/reui/frame";
import { COUNT_LINK, Page, StatusTag } from "../ui";
import { FailureView } from "../components/dashboard/failure";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { analyzeTemplate, canSendTemplate, templateRowsOf } from "@eccos/core/template-rules";
import {
  authoringReading,
  canEditStatus,
  categoryLabel,
  lastUpdated,
  qualityReading,
  rejectionReason,
  statusTag,
  statusWord,
  templateView,
  type TemplateRecord,
} from "../lib/template-view";
import { plainWhatsApp } from "../lib/whatsapp-format";
import { normalizeSearchQuery, normalizeSearchStatus, normalizeSearchWabaId } from "../lib/search";
import { SendTestSheet, type SendTestPhone } from "../components/templates/send-test-sheet";
import { DeleteTemplateDialog, type DeleteTarget } from "../components/templates/delete-template-dialog";
import { CONFIG_STALE_MS } from "../lib/route-stale";
import { rootRole } from "../lib/root-role";

type TemplatesSearch = { wabaId?: string; status?: string; q?: string };

export const Route = createFileRoute("/templates")({
  staleTime: CONFIG_STALE_MS,
  validateSearch: (search: Record<string, unknown>): TemplatesSearch => ({
    wabaId: normalizeSearchWabaId(search.wabaId),
    status: normalizeSearchStatus(search.status),
    q: normalizeSearchQuery(search.q),
  }),
  // Only the WABA is a loader dep: the filters read rows the page already has.
  loaderDeps: ({ search }) => ({ wabaId: search.wabaId }),
  loader: ({ deps }) => listTemplates({ data: { wabaId: deps.wabaId } }),
  component: TemplatesPage,
  pendingComponent: TemplatesPending,
});

function TemplatesPending() {
  const m = useMessages(templatesMessages);
  return <GridPending title={m.page.title} kicker={m.kicker} columns={pendingColumns(m)} />;
}

const columnHelper = createColumnHelper<DataGridFeatures, TemplateRecord>();

/** Few short columns, so they are sized in percentages (data rule 4); the
 * action column stays unsized and takes the slack. */
const NAME_WIDTH = "w-[38%]";
const CATEGORY_WIDTH = "w-[12%]";
const LANGUAGE_WIDTH = "w-[10%]";
const STATUS_WIDTH = "w-[20%]";
const UPDATED_WIDTH = "w-[12%]";

const STATUS_FILTERS = ["APPROVED", "PENDING", "REJECTED", "PAUSED", "DISABLED"];

/** The row's own door into the template page: the name, plus a line of its body. */
function nameColumn(m: TemplatesCopy, onOpen?: (row: TemplateRecord) => void) {
  return columnHelper.accessor("name", {
    id: "name",
    header: m.page.columns.name,
    cell: (info) => {
      const row = info.row.original;
      const name = info.getValue();
      if (!name) return <span className="text-muted-foreground">—</span>;
      const text = templateView(row)?.body;
      const body = text ? plainWhatsApp(text).replace(/\s+/g, " ").trim() : "";
      return (
        <span className="flex min-w-0 flex-col gap-0.5">
          {onOpen ? (
            <button
              type="button"
              // The row handles the same click; letting it through would navigate twice.
              onClick={(event) => {
                event.stopPropagation();
                onOpen(row);
              }}
              aria-label={m.page.open(name)}
              className={`w-fit font-mono text-xs text-foreground ${COUNT_LINK} hover:text-ink`}
            >
              {name}
            </button>
          ) : (
            <span className="font-mono text-xs">{name}</span>
          )}
          {body ? <span className="truncate text-xs text-muted-foreground">{body}</span> : null}
        </span>
      );
    },
    meta: { headerClassName: NAME_WIDTH, cellClassName: `${NAME_WIDTH} max-w-0` },
  });
}

const categoryColumn = (m: TemplatesCopy) =>
  columnHelper.accessor("category", {
    id: "category",
    header: m.page.columns.category,
    cell: (info) => categoryLabel(info.getValue(), m),
    meta: { headerClassName: CATEGORY_WIDTH, cellClassName: `${CATEGORY_WIDTH} whitespace-nowrap` },
  });

const languageColumn = (m: TemplatesCopy) =>
  columnHelper.accessor("language", {
    id: "language",
    header: m.page.columns.language,
    cell: (info) => <span className="font-mono text-xs">{info.getValue() ?? "—"}</span>,
    meta: { headerClassName: LANGUAGE_WIDTH, cellClassName: `${LANGUAGE_WIDTH} whitespace-nowrap` },
  });

/** The status tag, plus the one reason an operator would act on: a rejection, or poor quality. */
const statusColumn = (m: TemplatesCopy) =>
  columnHelper.accessor("status", {
    id: "status",
    header: m.page.columns.status,
    cell: (info) => {
      const row = info.row.original;
      const status = info.getValue();
      const rejected = rejectionReason(row, m);
      const quality = qualityReading(row, m);
      const note = rejected
        ? { text: rejected, ink: "text-destructive-foreground" }
        : quality && quality.tone !== "neutral"
          ? {
              text: m.quality.of(quality.label),
              ink: quality.tone === "warning" ? "text-warning-foreground" : "text-destructive-foreground",
            }
          : null;
      const tag = status ? statusTag(status, m) : null;
      return (
        <span className="flex flex-col items-start gap-1">
          {tag ? <StatusTag status={tag.label} tone={tag.tone} /> : "—"}
          {note ? <span className={`text-xs ${note.ink}`}>{note.text}</span> : null}
        </span>
      );
    },
    meta: { headerClassName: STATUS_WIDTH, cellClassName: STATUS_WIDTH },
  });

const updatedColumn = (m: TemplatesCopy) =>
  columnHelper.display({
    id: "updated",
    header: m.page.columns.updated,
    cell: (info) => {
      const date = lastUpdated(info.row.original);
      return date ? (
        <span className="font-mono text-xs" title={date.toISOString()}>
          {date.toISOString().slice(0, 10)}
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      );
    },
    meta: { headerClassName: UPDATED_WIDTH, cellClassName: `${UPDATED_WIDTH} whitespace-nowrap` },
  });

/** The pending view reads only the headers; the empty action column keeps its layout. */
const pendingColumns = (m: TemplatesCopy) => [
  nameColumn(m),
  categoryColumn(m),
  languageColumn(m),
  statusColumn(m),
  updatedColumn(m),
  columnHelper.display({
    id: "action",
    header: () => <span className="sr-only">{m.page.columns.actions}</span>,
    cell: () => null,
    meta: { skeleton: null },
  }),
];

/** Rows matching the status filter and the search box (name or body text). */
export function filterTemplates(rows: TemplateRecord[], status?: string, query?: string): TemplateRecord[] {
  const needle = query?.toLowerCase();
  return rows.filter((row) => {
    if (status && row.status?.toUpperCase() !== status.toUpperCase()) return false;
    if (!needle) return true;
    const body = templateView(row)?.body.toLowerCase() ?? "";
    return (row.name ?? "").toLowerCase().includes(needle) || body.includes(needle);
  });
}

function TemplatesPage() {
  const result = Route.useLoaderData();
  const { wabaId, status, q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const root = useLoaderData({ from: "__root__" });
  const router = useRouter();
  const m = useMessages(templatesMessages);
  const [sending, setSending] = useState<TemplateRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  // The box follows the URL (Clear filters, Back) without fighting a trailing space being typed.
  const [searchText, setSearchText] = useState(q ?? "");
  useEffect(() => {
    setSearchText((text) => (normalizeSearchQuery(text) === q ? text : (q ?? "")));
  }, [q]);

  const ready = root.ok && root.data.stage === "ready" ? root.data.scope : null;
  const selectedWabaId = wabaId ?? ready?.selectedWabaId;
  const phones: SendTestPhone[] =
    ready?.resources.wabas.find((waba) => waba.wabaId === selectedWabaId)?.phones ?? [];
  const canSend = Boolean(selectedWabaId) && phones.length > 0;
  const canOperate = rootRole(root)?.canOperate ?? false;

  if (!result.ok) {
    return (
      <Page title={m.page.title} kicker={m.kicker}>
        <FailureView failure={result} />
      </Page>
    );
  }

  const templates = result.data;
  if (!templates.ok) {
    const detail =
      typeof templates.error === "string" ? templates.error : JSON.stringify(templates.error, null, 2);
    return (
      <Page title={m.page.title} kicker={m.kicker}>
        <Frame variant="default" spacing="sm">
          <FramePanel fit>
            <FrameHeader>
              <FrameTitle>{m.page.loadFailedTitle}</FrameTitle>
              <FrameDescription>{m.page.loadFailed}</FrameDescription>
            </FrameHeader>
            <pre className="mt-2 overflow-auto border border-destructive/20 bg-destructive/10 p-3 text-destructive-foreground text-xs whitespace-pre-wrap break-words">
              {detail}
            </pre>
          </FramePanel>
        </Frame>
      </Page>
    );
  }

  const rows = templateRowsOf(templates.data) as TemplateRecord[];
  const visible = filterTemplates(rows, status, q);

  /** A row opens its template's page on its own language, editable or read-only. */
  const openTemplate = (row: TemplateRecord) => {
    const { name, language } = row;
    if (name) navigate({ to: "/templates/$name", params: { name }, search: { wabaId, language } });
  };

  /** What each row's menu allows. */
  function actionsFor(row: TemplateRecord) {
    const authoring = authoringReading(row);
    const sendable = canSend && canSendTemplate(row.status) && Boolean(row.name && row.language);
    const editable = authoring.ok && Boolean(row.id) && canEditStatus(row.status);
    const { name, language } = row;
    return {
      onSend: sendable ? () => setSending(row) : undefined,
      onSendList:
        sendable && canOperate && name
          ? () => navigate({ to: "/broadcasts/new", search: { wabaId, template: name, language } })
          : undefined,
      onEdit: editable && name ? () => navigate({ to: "/templates/$name", params: { name }, search: { wabaId, language } }) : undefined,
      onView: !editable && name ? () => navigate({ to: "/templates/$name", params: { name }, search: { wabaId, language } }) : undefined,
      onAddLanguage: authoring.ok && name ? () => navigate({ to: "/templates/$name", params: { name }, search: { wabaId, add: true } }) : undefined,
      onDuplicate: authoring.ok && name ? () => navigate({ to: "/templates/new", search: { wabaId, from: name, language } }) : undefined,
      onDelete:
        row.id && row.name && row.language && row.status?.toUpperCase() !== "PENDING_DELETION"
          ? () =>
              setDeleteTarget({
                templateId: row.id ?? "",
                name: row.name ?? "",
                language: row.language ?? "",
                status: row.status,
              })
          : undefined,
    };
  }

  const actionColumn = columnHelper.display({
    id: "action",
    header: () => <span className="sr-only">{m.page.columns.actions}</span>,
    cell: (info) => {
      const row = info.row.original;
      const actions = actionsFor(row);
      if (!actions.onSend && !actions.onSendList && !actions.onEdit && !actions.onView && !actions.onAddLanguage && !actions.onDuplicate && !actions.onDelete) {
        return <span className="text-muted-foreground">—</span>;
      }
      return <TemplateRowActions name={row.name ?? ""} language={row.language} {...actions} />;
    },
    meta: { headerClassName: "text-right", cellClassName: "text-right whitespace-nowrap" },
  });

  const newTemplate = () => navigate({ to: "/templates/new", search: { wabaId } });

  const setFilter = (patch: Partial<TemplatesSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  const toolbar = (
    <>
      <label className="sr-only" htmlFor="template-search">
        {m.page.search}
      </label>
      <span className="relative">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="template-search"
          type="search"
          value={searchText}
          placeholder={m.page.searchPlaceholder}
          autoComplete="off"
          className="h-8 w-44 rounded-none pl-7 text-sm"
          onChange={(event) => {
            setSearchText(event.target.value);
            setFilter({ q: normalizeSearchQuery(event.target.value) });
          }}
        />
      </span>
      <label className="sr-only" htmlFor="template-status-filter">
        {m.page.filterByStatus}
      </label>
      <Select value={status ?? "all"} onValueChange={(value) => setFilter({ status: !value || value === "all" ? undefined : value })}>
        <SelectTrigger id="template-status-filter" size="sm" className="w-36">
          <SelectValue>{(value: string | null) => (value === "all" ? m.page.allStatuses : statusWord(value, m))}</SelectValue>
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem value="all">{m.page.allStatuses}</SelectItem>
          {STATUS_FILTERS.map((value) => (
            <SelectItem key={value} value={value}>
              {statusWord(value, m)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selectedWabaId ? (
        <Button type="button" size="sm" onClick={newTemplate}>
          {m.page.newTemplate}
        </Button>
      ) : null}
    </>
  );

  const narrowed = Boolean(status || q);

  return (
    <Page title={m.page.title} kicker={m.kicker} actions={toolbar}>
      <LogGrid
        columns={
          selectedWabaId
            ? [nameColumn(m, openTemplate), categoryColumn(m), languageColumn(m), statusColumn(m), updatedColumn(m), actionColumn]
            : [nameColumn(m, openTemplate), categoryColumn(m), languageColumn(m), statusColumn(m), updatedColumn(m)]
        }
        data={visible}
        onRowClick={openTemplate}
        emptyMessage={
          narrowed ? (
            <GridEmptyState
              label={m.page.noMatchesLabel}
              description={m.page.noMatches}
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-none"
                  onClick={() => setFilter({ status: undefined, q: undefined })}
                >
                  {m.page.clearFilters}
                </Button>
              }
            />
          ) : (
            <GridEmptyState
              label={m.page.emptyLabel}
              description={m.page.empty}
              action={
                selectedWabaId ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-none"
                    onClick={newTemplate}
                  >
                    {m.page.newTemplate}
                  </Button>
                ) : undefined
              }
            />
          )
        }
        getRowId={(row) => row.id ?? `${row.name ?? "?"}-${row.language ?? "?"}`}
      />

      {sending && selectedWabaId ? (
        <SendTestSheet
          key={`${sending.name}:${sending.language}`}
          open
          onOpenChange={(open) => {
            if (!open) setSending(null);
          }}
          wabaId={selectedWabaId}
          templateName={sending.name ?? ""}
          languageCode={sending.language ?? ""}
          status={sending.status}
          sendability={analyzeTemplate(sending)}
          phones={phones}
          view={templateView(sending)}
        />
      ) : null}

      {deleteTarget && selectedWabaId ? (
        <DeleteTemplateDialog
          key={deleteTarget.templateId}
          wabaId={selectedWabaId}
          target={deleteTarget}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
          onDeleted={() => {
            invalidatePage(router);
          }}
        />
      ) : null}
    </Page>
  );
}


/**
 * The row's acts behind one kebab: they all leave the console or open a form,
 * so a deliberate second click is right (data rule 5). Reading the template is
 * the row itself.
 */
function TemplateRowActions({
  name,
  language,
  onSend,
  onSendList,
  onEdit,
  onView,
  onAddLanguage,
  onDuplicate,
  onDelete,
}: {
  name: string;
  language: string | undefined;
  onSend?: () => void;
  /** A broadcast of this template: `/broadcasts/new` with it chosen. */
  onSendList?: () => void;
  onEdit?: () => void;
  /** The authoring page, read-only: the template cannot be edited here. */
  onView?: () => void;
  onAddLanguage?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
}) {
  const m = useMessages(templatesMessages);
  return (
    // Stops the row's click, and covers only the trigger (inline-flex): see
    // DASHBOARD-DESIGN.md, "Table rows".
    // biome-ignore lint/a11y/useKeyWithClickEvents: a shield over the trigger, not a control
    <span className="inline-flex" onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-none"
              aria-label={m.page.actionsFor(name, language)}
            />
          }
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          {onSend ? <DropdownMenuItem onClick={onSend}>{m.rowMenu.send}</DropdownMenuItem> : null}
          {onSendList ? <DropdownMenuItem onClick={onSendList}>{m.rowMenu.sendList}</DropdownMenuItem> : null}
          {onEdit ? <DropdownMenuItem onClick={onEdit}>{m.rowMenu.edit}</DropdownMenuItem> : null}
          {onView ? <DropdownMenuItem onClick={onView}>{m.rowMenu.view}</DropdownMenuItem> : null}
          {onAddLanguage ? <DropdownMenuItem onClick={onAddLanguage}>{m.rowMenu.addLanguage}</DropdownMenuItem> : null}
          {onDuplicate ? <DropdownMenuItem onClick={onDuplicate}>{m.rowMenu.duplicate}</DropdownMenuItem> : null}
          {onDelete ? (
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              {m.rowMenu.delete}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
