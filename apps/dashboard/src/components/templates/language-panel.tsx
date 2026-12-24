import { MoreHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMessages, useTimes } from "../../i18n/context";
import type { TemplatesCopy } from "../../messages/templates/en";
import { templates } from "../../messages/templates";
import { StatusTag } from "../../ui";
import { MACHINE_CLASS, SECONDARY_TIER, SUPPORT_TIER } from "../dashboard/plain-table";
import type { LanguageDraft } from "../../lib/template-draft";
import { readOnlyContent, refusalLine, type LanguageTab } from "../../lib/template-group";
import { languageOptions } from "../../lib/template-languages";
import { authoringReading, lastUpdated, managerUrl, qualityReading, rejectionReason, statusTag } from "../../lib/template-view";
import type { HeaderPatch } from "./header-field";
import { LanguageFields, LanguageReadOnly } from "./language-fields";

/** The line beside an existing language's status tag. */
function metaLine(tab: LanguageTab, m: TemplatesCopy, date: (at: number) => string): string {
  if (!tab.row) return m.panel.submittedHere;
  const quality = qualityReading(tab.row, m);
  const updated = lastUpdated(tab.row);
  return [quality ? m.quality.inLine(quality.label) : null, updated ? m.panel.updated(date(updated.getTime())) : null]
    .filter(Boolean)
    .join(" · ");
}

/**
 * One language's panel: what it is at Meta (or the language picker for a draft),
 * the callout its state calls for, and its content, editable or read-only.
 */
export function LanguagePanel({
  tab,
  wabaId,
  takenLanguages,
  canRemove,
  onChange,
  onHeader,
  onLanguageChange,
  onRemove,
  onSend,
  onSendList,
  onDelete,
}: {
  tab: LanguageTab;
  wabaId: string;
  /** Codes the other tabs use, so a draft cannot pick one twice. */
  takenLanguages: string[];
  canRemove: boolean;
  onChange: (draft: LanguageDraft) => void;
  onHeader: (patch: HeaderPatch) => void;
  onLanguageChange: (code: string) => void;
  onRemove: () => void;
  onSend?: () => void;
  onSendList?: () => void;
  onDelete?: () => void;
}) {
  const m = useMessages(templates);
  const times = useTimes();
  const label = m.languageName(tab.language);
  const rejected = tab.status === "REJECTED" && tab.row ? rejectionReason(tab.row, m) : null;
  const isDraft = tab.status === null;

  return (
    <div className="flex flex-col gap-6">
      {isDraft ? (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full max-w-xs">
            <label htmlFor="template-language" className={`mb-1 block ${MACHINE_CLASS}`}>
              {m.panel.language}
            </label>
            <Select value={tab.language} onValueChange={(value) => value && onLanguageChange(value)}>
              <SelectTrigger id="template-language" className="w-full rounded-none">
                <SelectValue>{(value: string) => `${m.languageName(value)} · ${value}`}</SelectValue>
              </SelectTrigger>
              <SelectContent align="start">
                {languageOptions(tab.language, takenLanguages, m.languageName).map((entry) => (
                  <SelectItem key={entry.code} value={entry.code}>
                    {entry.label} {"·"} {entry.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {canRemove ? (
            <button
              type="button"
              onClick={onRemove}
              className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              {m.panel.removeLanguage}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex items-center gap-3">
          {tab.status ? <StatusTag status={statusTag(tab.status, m).label} tone={statusTag(tab.status, m).tone} /> : null}
          <span className={`min-w-0 flex-1 ${SECONDARY_TIER}`}>{metaLine(tab, m, times.date)}</span>
          {onSend || onSendList || onDelete ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button type="button" variant="outline" size="icon-sm" className="rounded-none" aria-label={m.panel.actionsFor(label)} />
                }
              >
                <MoreHorizontalIcon aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-40">
                {onSend ? <DropdownMenuItem onClick={onSend}>{m.rowMenu.send}</DropdownMenuItem> : null}
                {onSendList ? <DropdownMenuItem onClick={onSendList}>{m.rowMenu.sendList}</DropdownMenuItem> : null}
                {onDelete ? (
                  <DropdownMenuItem variant="destructive" onClick={onDelete}>
                    {m.rowMenu.delete}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      )}

      {tab.error ? (
        <Callout tone="error">
          <p className="m-0 font-medium text-foreground">{refusalLine(tab, m)}</p>
          <p className={`m-0 mt-1 ${SUPPORT_TIER}`}>
            {tab.error.title}. {tab.error.detail}
          </p>
          {tab.error.secondary ? (
            <p className="m-0 mt-1 font-mono text-xs break-words text-muted-foreground">{tab.error.secondary}</p>
          ) : null}
        </Callout>
      ) : null}

      {tab.status === "REJECTED" ? (
        <Callout tone="error">
          <p className="m-0 font-medium text-foreground">{m.panel.rejected(label, rejected)}</p>
          <p className={`m-0 mt-1 ${SUPPORT_TIER}`}>{m.panel.rejectedHint}</p>
        </Callout>
      ) : null}

      {tab.status === "APPROVED" && tab.dirty ? <Callout tone="warning">{m.panel.approvedEditNotice}</Callout> : null}

      {tab.readOnly ? (
        <>
          <p className={`m-0 max-w-prose text-pretty ${SUPPORT_TIER}`}>
            {tab.readOnly}
            {tab.row && !authoringReading(tab.row, m).ok ? (
              <>
                {` ${m.panel.editOrDuplicate.before} `}
                <a href={managerUrl(wabaId)} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                  {m.panel.editOrDuplicate.link}
                </a>
                {m.panel.editOrDuplicate.after}
              </>
            ) : null}
          </p>
          <LanguageReadOnly content={readOnlyContent(tab, m)} />
        </>
      ) : (
        <LanguageFields draft={tab.draft} onChange={onChange} onHeader={onHeader} wabaId={wabaId} />
      )}
    </div>
  );
}
