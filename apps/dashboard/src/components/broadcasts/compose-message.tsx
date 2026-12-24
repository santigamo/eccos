import { Link } from "@tanstack/react-router";
import { Callout } from "@/components/ui/callout";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TemplateHeaderMediaFormat } from "@eccos/gateway-contract";
import { broadcastTemplates, templateId } from "../../lib/broadcast-draft";
import { languageNameIn } from "../../lib/template-languages";
import type { Locale } from "../../i18n/locales";
import {
  categoryLabel,
  qualityReading,
  type TemplateRecord,
} from "../../lib/template-view";
import { useLocale, useMessages } from "../../i18n/context";
import { broadcasts } from "../../messages/broadcasts";
import { templates } from "../../messages/templates";
import { COUNT_LINK, StatusTag } from "../../ui";
import { SECONDARY_TIER } from "../dashboard/plain-table";
import { Row, Rows } from "../dashboard/settings-section";
import { SendMediaField } from "../templates/send-media-field";
import type { SendTestPhone } from "../templates/send-test-sheet";
import type { HeaderPatch, HeaderValue } from "../../lib/header-media";

const optionLabel = (row: TemplateRecord, locale: Locale) =>
  `${row.name} · ${languageNameIn(locale, row.language ?? "")} ${row.language ?? ""}`;

/** The message half of compose: the template, the sending number, the team's name for it, and the header's file or link when the template has one. */
export function ComposeMessage({
  wabaId,
  senderWabaId,
  rows,
  template,
  onTemplate,
  phones,
  phoneNumberId,
  onPhone,
  label,
  onLabel,
  headerMedia,
  header,
  onHeader,
}: {
  /** The `wabaId` search param, carried on links. */
  wabaId?: string;
  /** The WhatsApp Business account that sends. */
  senderWabaId: string;
  rows: TemplateRecord[];
  template: TemplateRecord | null;
  onTemplate: (id: string) => void;
  phones: SendTestPhone[];
  phoneNumberId: string;
  onPhone: (id: string) => void;
  label: string;
  onLabel: (label: string) => void;
  headerMedia: TemplateHeaderMediaFormat | null;
  header: HeaderValue;
  onHeader: (patch: HeaderPatch) => void;
}) {
  const m = useMessages(broadcasts).compose;
  const rules = useMessages(templates).rules;
  const { locale } = useLocale();
  const { ready, unavailable, others } = broadcastTemplates(rows, rules);
  const quality = template ? qualityReading(template) : null;

  if (ready.length === 0 && unavailable.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 p-5">
        <p className="m-0 text-sm text-muted-foreground">
          {m.noTemplates}
        </p>
        <Link
          to="/templates/new"
          search={{ wabaId }}
          className={`text-sm text-foreground underline underline-offset-4`}
        >
          {m.newTemplate}
        </Link>
      </div>
    );
  }

  return (
    <Rows>
      <Row label={m.template}>
        <span className="flex flex-col gap-2 py-1">
          <span className="flex flex-wrap items-center gap-3">
            <Select
              value={template ? templateId(template) : ""}
              onValueChange={(id) => id && onTemplate(id)}
            >
              <SelectTrigger
                aria-label={m.template}
                className="w-80 max-w-full rounded-none font-mono"
              >
                <SelectValue>
                  {() =>
                    template ? optionLabel(template, locale) : m.chooseTemplate
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent align="start">
                {ready.map((row) => (
                  <SelectItem
                    key={templateId(row)}
                    value={templateId(row)}
                    className="font-mono"
                  >
                    {optionLabel(row, locale)}
                  </SelectItem>
                ))}
                {unavailable.length > 0 ? (
                  <SelectGroup>
                    <SelectLabel>{m.notAvailable}</SelectLabel>
                    {unavailable.map(({ row, reason }) => (
                      <SelectItem
                        key={templateId(row)}
                        value={templateId(row)}
                        disabled
                      >
                        <span className="flex flex-col">
                          <span className="font-mono">{optionLabel(row, locale)}</span>
                          <span className={SECONDARY_TIER}>{reason}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ) : null}
              </SelectContent>
            </Select>
            {template ? (
              <>
                <StatusTag status={categoryLabel(template.category)} />
                <Link
                  to="/templates/$name"
                  params={{ name: template.name ?? "" }}
                  search={{ wabaId, language: template.language }}
                  target="_blank"
                  className={`text-sm font-normal text-muted-foreground underline ${COUNT_LINK} hover:text-foreground`}
                >
                  {m.openTemplate}
                </Link>
              </>
            ) : null}
          </span>
          <span className={`font-normal ${SECONDARY_TIER}`}>
            {m.onlyApproved}
            {others > 0 ? m.others(others) : ""}
          </span>
          {quality && quality.tone !== "neutral" ? (
            <Callout tone="warning">
              {m.quality(quality.label)}
            </Callout>
          ) : null}
        </span>
      </Row>
      <Row label={m.from}>
        {phones.length > 1 ? (
          <Select
            value={phoneNumberId}
            onValueChange={(id) => id && onPhone(id)}
          >
            <SelectTrigger
              aria-label={m.from}
              className="w-64 max-w-full rounded-none font-mono"
            >
              <SelectValue>
                {(id: string) =>
                  phones.find((phone) => phone.phoneNumberId === id)
                    ?.displayPhoneNumber || id
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="start">
              {phones.map((phone) => (
                <SelectItem
                  key={phone.phoneNumberId}
                  value={phone.phoneNumberId}
                  className="font-mono"
                >
                  {phone.displayPhoneNumber || phone.phoneNumberId}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="font-mono text-sm font-normal">
            {phones[0]?.displayPhoneNumber || phones[0]?.phoneNumberId || "—"}
          </span>
        )}
      </Row>
      <Row label={m.name}>
        <span className="flex flex-wrap items-center gap-3">
          <Input
            aria-label={m.name}
            className="w-80 max-w-full font-normal"
            maxLength={80}
            value={label}
            placeholder={m.namePlaceholder}
            onChange={(event) => onLabel(event.target.value)}
          />
          <span className={`font-normal ${SECONDARY_TIER}`}>
            {m.nameNote}
          </span>
        </span>
      </Row>
      {headerMedia ? (
        <Row label={m.header[headerMedia].label}>
          <div className="py-1">
            <SendMediaField
              format={headerMedia}
              value={header}
              onChange={onHeader}
              from={{ wabaId: senderWabaId, phoneNumberId }}
              label={m.header[headerMedia].label}
              note={m.header[headerMedia].note}
            />
          </div>
        </Row>
      ) : null}
    </Rows>
  );
}
