import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMessages } from "../../i18n/context";
import { failureCopy } from "../../lib/failure";
import { conversations } from "../../messages/conversations";
import { errors } from "../../messages/errors";
import { templates } from "../../messages/templates";
import {
  analyzeTemplate,
  canSendTemplate,
  templateRowsOf,
  type TemplateListRow,
} from "@eccos/core/template-rules";
import { listTemplates } from "../../server/gateway";
import type { Failure } from "../../server/gateway";
import { SendTestForm, type SendTestPhone } from "../templates/send-test-sheet";
import { templateView } from "../../lib/template-view";
import { GridEmptyState } from "../grid/empty-state";

export interface SendTemplateProps {
  wabaId: string;
  /** The customer's number, digits only. Absent: the form asks for the recipient. */
  waId?: string;
  phoneNumberId: string;
  phones: SendTestPhone[];
  title?: string;
  description?: string;
  onSent: (recipient: string) => void;
}

/**
 * "Send a template" from a conversation, for a customer outside the 24-hour
 * window. It lists the approved templates, as /templates does, and the chosen
 * one opens the same form: with this customer as the recipient when `waId` is
 * given, otherwise asking for one, and with this thread's number as the sender.
 */
export function SendTemplateSheet({
  open,
  onOpenChange,
  title,
  description,
  ...template
}: SendTemplateProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const m = useMessages(conversations).sendTemplate;
  const t = useMessages(templates).sendSheet;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-2 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="gap-2">
          <SheetTitle>{title ?? m.title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <TemplateChoice
          wabaId={template.wabaId}
          emptyDescription={m.empty}
        >
          {(chosen, back) => (
            <div className="flex flex-col gap-2">
              <div className="px-4">
                <Button type="button" variant="outline" size="sm" className="rounded-none" onClick={back}>
                  {t.back}
                </Button>
              </div>
              <SendTestForm
                key={`${chosen.name}:${chosen.language}`}
                wabaId={template.wabaId}
                templateName={chosen.name ?? ""}
                languageCode={chosen.language ?? ""}
                sendability={analyzeTemplate(chosen)}
                phones={template.phones}
                initialPhoneNumberId={template.phoneNumberId}
                recipient={template.waId}
                onSent={template.onSent}
                sendLabel={m.send}
                view={templateView(chosen)}
              />
            </div>
          )}
        </TemplateChoice>
      </SheetContent>
    </Sheet>
  );
}

/** A failed read keeps its failure, so a language switch rewords it; `null` is the gateway's own error answer. */
type Loaded =
  | { kind: "loading" }
  | { kind: "failed"; failure: Failure | null }
  | { kind: "ready"; rows: TemplateListRow[] };

/** The approved templates the console can fill in, read as /templates reads them. */
function sendableRows(payload: unknown): TemplateListRow[] {
  return templateRowsOf(payload).filter(
    (row) => canSendTemplate(row.status) && Boolean(row.name && row.language) && analyzeTemplate(row).kind === "ready",
  );
}

/** Reads the list when it mounts; the chosen template then renders `children` in place of the list. */
export function TemplateChoice({
  wabaId,
  emptyDescription,
  children,
}: {
  wabaId: string;
  emptyDescription: string;
  children: (chosen: TemplateListRow, back: () => void) => ReactNode;
}) {
  const m = useMessages(templates).sendSheet;
  const e = useMessages(errors);
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  const [chosen, setChosen] = useState<TemplateListRow | null>(null);

  useEffect(() => {
    let live = true;
    listTemplates({ data: { wabaId } }).then(
      (result) => {
        if (!live) return;
        if (!result.ok) {
          setLoaded({ kind: "failed", failure: result });
        } else if (!result.data.ok) {
          setLoaded({ kind: "failed", failure: null });
        } else {
          setLoaded({ kind: "ready", rows: sendableRows(result.data.data) });
        }
      },
      () => {
        if (live) setLoaded({ kind: "failed", failure: null });
      },
    );
    return () => {
      live = false;
    };
  }, [wabaId]);

  if (loaded.kind === "loading") {
    return (
      <p aria-busy="true" className="m-0 px-4 pb-4 text-sm text-muted-foreground">
        {m.loading}
      </p>
    );
  }

  if (loaded.kind === "failed") {
    const copy = loaded.failure ? failureCopy(loaded.failure, e.failure) : { title: m.loadFailedTitle, detail: m.loadFailed };
    return (
      <div className="px-4 pb-4">
        <p role="alert" className="m-0 border-l-2 border-destructive px-3 py-2 text-sm">
          <span className="block text-destructive-foreground">{copy.title}</span>
          <span className="block text-muted-foreground">{copy.detail}</span>
        </p>
      </div>
    );
  }

  if (chosen) return children(chosen, () => setChosen(null));

  if (loaded.rows.length === 0) {
    return (
      <div className="px-4 pb-4">
        <GridEmptyState label={m.noneLabel} description={emptyDescription} />
      </div>
    );
  }

  return (
    <ul aria-label={m.approvedList} className="m-0 flex list-none flex-col gap-2 p-0 px-4 pb-4">
      {loaded.rows.map((row) => (
        <li key={`${row.name}:${row.language}`}>
          <button
            type="button"
            onClick={() => setChosen(row)}
            className="flex w-full items-center justify-between gap-3 border border-(--line-strong) bg-(--ghost-fill) px-3 py-2 text-left outline-none hover:border-(--ghost-edge-hover) focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 cursor-pointer"
          >
            <span className="font-mono text-xs break-all text-foreground">{row.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{row.language}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
