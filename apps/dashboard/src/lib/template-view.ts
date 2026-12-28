/**
 * One Meta template row, read for display: the parts a WhatsApp preview draws,
 * the example values Meta stored with it, and the review facts the list and
 * the template sheet show. Pure, so every branch is asserted without a DOM.
 */

import { exampleValueOf, type HeaderDraft, type TemplateDraft } from "./template-draft";
import { analyzeDraftBody, isHeaderMediaFormat, type TemplateListRow } from "@eccos/core/template-rules";
import { type TemplatesCopy, en } from "../messages/templates/en";
import type { StatusTone } from "../ui";
import { ruleMessage } from "./template-rule-copy";

const MEDIA_FORMATS = ["IMAGE", "VIDEO", "DOCUMENT", "LOCATION"] as const;
export type HeaderFormat = (typeof MEDIA_FORMATS)[number];

export type TemplateHeader =
  | { format: "TEXT"; text: string }
  | { format: HeaderFormat; exampleUrl: string | null };

export type ButtonKind = "url" | "phone" | "quick_reply" | "copy_code" | "otp" | "flow" | "other";

export interface TemplateButton {
  kind: ButtonKind;
  text: string;
  url?: string;
  phone?: string;
  /** Meta's stored example for a dynamic URL. */
  exampleUrl?: string;
}

export interface TemplateView {
  header: TemplateHeader | null;
  body: string;
  footer: string;
  buttons: TemplateButton[];
  /** Meta's stored example values by placeholder key (`"1"`, or a parameter name). */
  headerExamples: Record<string, string>;
  bodyExamples: Record<string, string>;
}

interface Component {
  type?: unknown;
  format?: unknown;
  text?: unknown;
  buttons?: unknown;
  example?: {
    header_text?: unknown;
    header_handle?: unknown;
    body_text?: unknown;
    body_text_named_params?: unknown;
    header_text_named_params?: unknown;
  };
}

interface MetaButton {
  type?: unknown;
  text?: unknown;
  url?: unknown;
  phone_number?: unknown;
  example?: unknown;
}

const BUTTON_KINDS: Record<string, ButtonKind> = {
  URL: "url",
  PHONE_NUMBER: "phone",
  QUICK_REPLY: "quick_reply",
  COPY_CODE: "copy_code",
  OTP: "otp",
  FLOW: "flow",
};

const HEADER_FORMATS: ReadonlySet<string> = new Set(MEDIA_FORMATS);

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function upper(value: unknown): string {
  return str(value).toUpperCase();
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function namedExamples(value: unknown, into: Record<string, string>) {
  if (!Array.isArray(value)) return;
  for (const entry of value as { param_name?: unknown; example?: unknown }[]) {
    if (typeof entry?.param_name === "string" && typeof entry.example === "string") {
      into[entry.param_name] = entry.example;
    }
  }
}

/** `null` when the row carries no components at all. */
export function templateView(row: { components?: unknown }): TemplateView | null {
  if (!Array.isArray(row.components)) return null;
  const parts = row.components as Component[];
  const find = (type: string) => parts.find((part) => upper(part?.type) === type);
  const headerExamples: Record<string, string> = {};
  const bodyExamples: Record<string, string> = {};

  const headerPart = find("HEADER");
  let header: TemplateHeader | null = null;
  if (headerPart) {
    const format = upper(headerPart.format) || "TEXT";
    if (HEADER_FORMATS.has(format)) {
      header = { format: format as HeaderFormat, exampleUrl: strings(headerPart.example?.header_handle)[0] ?? null };
    } else {
      header = { format: "TEXT", text: str(headerPart.text) };
      strings(headerPart.example?.header_text).forEach((value, index) => {
        headerExamples[String(index + 1)] = value;
      });
      namedExamples(headerPart.example?.header_text_named_params, headerExamples);
    }
  }

  const bodyPart = find("BODY");
  const sets = bodyPart?.example?.body_text;
  (Array.isArray(sets) ? strings(sets[0]) : []).forEach((value, index) => {
    bodyExamples[String(index + 1)] = value;
  });
  namedExamples(bodyPart?.example?.body_text_named_params, bodyExamples);

  const buttonsPart = find("BUTTONS");
  const buttons = Array.isArray(buttonsPart?.buttons)
    ? (buttonsPart.buttons as MetaButton[]).map((button): TemplateButton => {
        const kind = BUTTON_KINDS[upper(button?.type)] ?? "other";
        const url = str(button?.url);
        const phone = str(button?.phone_number);
        const exampleUrl = strings(button?.example)[0];
        return {
          kind,
          text: str(button?.text),
          ...(url ? { url } : {}),
          ...(phone ? { phone } : {}),
          ...(exampleUrl ? { exampleUrl } : {}),
        };
      })
    : [];

  return {
    header,
    body: str(bodyPart?.text),
    footer: str(find("FOOTER")?.text),
    buttons,
    headerExamples,
    bodyExamples,
  };
}

/** The fields the list asks Meta for beyond the defaults (`TEMPLATE_LIST_FIELDS`). */
export interface TemplateReviewFields {
  sub_category?: string;
  previous_category?: string;
  rejected_reason?: string;
  quality_score?: { score?: string; reasons?: string[] | null };
  last_updated_time?: string;
}

export type TemplateRecord = TemplateListRow & TemplateReviewFields;

/** Why Meta rejected the template, or `null` when it says nothing useful. */
export function rejectionReason(row: TemplateRecord, m: TemplatesCopy = en): string | null {
  const reason = upper(row.rejected_reason);
  if (!reason || reason === "NONE") return null;
  return m.rejection[reason] ?? reason.toLowerCase().replaceAll("_", " ");
}

export type QualityTone = "neutral" | "warning" | "destructive";

/** Meta's quality rating in its own WhatsApp Manager words. `null` when absent. */
export function qualityReading(row: TemplateRecord, m: TemplatesCopy = en): { label: string; tone: QualityTone } | null {
  switch (upper(row.quality_score?.score)) {
    case "GREEN":
      return { label: m.quality.high, tone: "neutral" };
    case "YELLOW":
      return { label: m.quality.medium, tone: "warning" };
    case "RED":
      return { label: m.quality.low, tone: "destructive" };
    case "UNKNOWN":
      return { label: m.quality.notRated, tone: "neutral" };
    default:
      return null;
  }
}

/** `Utility`, `Marketing`, `Authentication`. */
export function categoryLabel(category: string | undefined, m: TemplatesCopy = en): string {
  const value = str(category).toLowerCase();
  return value ? (m.categories[value] ?? value[0]?.toUpperCase() + value.slice(1)) : "—";
}

/** Meta's `last_updated_time` ("2026-10-02T09:14:31+0000") as a date, or `null`. */
export function lastUpdated(row: TemplateRecord): Date | null {
  const raw = str(row.last_updated_time).replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const date = raw ? new Date(raw) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** A Meta status as the console says it, lowercase: its own word, or Meta's with the underscores out. */
export function statusWord(status: string | null | undefined, m: TemplatesCopy = en): string {
  const key = (status ?? "").toLowerCase();
  if (!key) return m.unknownStatus;
  return m.statuses[key] ?? key.replaceAll("_", " ");
}

const STATUS_TONES: Record<string, StatusTone> = {
  approved: "success",
  pending: "warning",
  paused: "warning",
  rejected: "destructive",
  "not created": "destructive",
};

/** The status tag's label in the console's language and its tone, which follows Meta's status, not the words. */
export function statusTag(status: string, m: TemplatesCopy = en): { label: string; tone: StatusTone } {
  return { label: statusWord(status, m).toUpperCase(), tone: STATUS_TONES[status.toLowerCase()] ?? "neutral" };
}

/** Meta's edit window: only these statuses can be edited at all. */
export function canEditStatus(status: string | undefined): boolean {
  return ["APPROVED", "REJECTED", "PAUSED"].includes(upper(status));
}

/** `null` for a header the form cannot hold: text or a location. */
function headerDraft(header: TemplateHeader, row: TemplateRecord): HeaderDraft | null {
  const format = header.format.toLowerCase();
  if (header.format === "TEXT" || !isHeaderMediaFormat(format)) return null;
  return { format, sample: { sampleOf: { name: str(row.name), language: str(row.language) }, previewUrl: header.exampleUrl } };
}

/** The draft's header as the preview draws it. */
export function previewHeader(header: HeaderDraft | null): TemplateHeader | null {
  return header && { format: header.format.toUpperCase() as HeaderFormat, exampleUrl: header.sample?.previewUrl ?? null };
}

export type AuthoringReading =
  | { ok: true; draft: TemplateDraft }
  | { ok: false; reason: string };

/** Everything else is refused: Meta's edit replaces every component, so one the form cannot hold would be deleted. */
const AUTHORED_TYPES = new Set(["HEADER", "BODY", "FOOTER", "BUTTONS"]);

/**
 * Can the console's form carry this template, and with what draft?
 *
 * The form authors one shape: an optional media header, a positional body, an
 * optional footer and up to three URL buttons. Edit and duplicate are offered only for templates of that
 * shape — anything else would silently drop the parts the form cannot hold,
 * because Meta's edit replaces every component.
 */
export function authoringReading(row: TemplateRecord, m: TemplatesCopy = en): AuthoringReading {
  const category = upper(row.category);
  if (category !== "UTILITY" && category !== "MARKETING") {
    return { ok: false, reason: m.reading.authentication };
  }
  if (upper(row.parameter_format) === "NAMED") {
    return { ok: false, reason: m.reading.named };
  }
  const view = templateView(row);
  if (!view || !view.body) return { ok: false, reason: m.reading.noBody };
  const other = (row.components as { type?: unknown }[]).find(
    (part) => !AUTHORED_TYPES.has(upper(part?.type)),
  );
  if (other) {
    return { ok: false, reason: m.reading.component(upper(other.type).toLowerCase().replaceAll("_", " ")) };
  }
  const header = view.header ? headerDraft(view.header, row) : null;
  if (view.header && !header) {
    return { ok: false, reason: m.reading.header(m.reading.headerKinds[view.header.format] ?? view.header.format) };
  }
  if (view.buttons.length > 3 || view.buttons.some((button) => button.kind !== "url")) {
    return { ok: false, reason: m.reading.buttons };
  }
  const body = analyzeDraftBody(view.body);
  if (!body.ok) return { ok: false, reason: ruleMessage(body.rule, m.rules) };
  const count = body.paramCount;
  return {
    ok: true,
    draft: {
      name: str(row.name),
      language: str(row.language),
      category: category as TemplateDraft["category"],
      header,
      body: view.body,
      examples: Array.from({ length: count }, (_, index) => view.bodyExamples[String(index + 1)] ?? ""),
      footer: view.footer,
      buttons: view.buttons.map((button) => ({
        text: button.text,
        url: button.url ?? "",
        example: exampleValueOf(button.url ?? "", button.exampleUrl ?? ""),
      })),
    },
  };
}

/** Best-effort deep link into WhatsApp Manager's template list for this WABA. */
export function managerUrl(wabaId: string): string {
  return `https://business.facebook.com/wa/manage/message-templates/?waba_id=${encodeURIComponent(wabaId)}`;
}
