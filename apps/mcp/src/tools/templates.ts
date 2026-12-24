import { isBsuid } from "@eccos/core/bsuid";
import {
  LANGUAGE_PATTERN,
  MAX_BODY_PARAMS,
  MAX_BUTTON_PARAMS,
  MAX_BUTTON_TEXT_LENGTH,
  MAX_CREATE_BUTTONS,
  MAX_FOOTER_LENGTH,
  TEMPLATE_ID_PATTERN,
  TEMPLATE_NAME_PATTERN,
  type TemplateHeaderMedia,
  type TemplateListRow,
  type TemplateRule,
  analyzeTemplate,
  canSendTemplate,
  templateRowsOf,
  validateTemplateDraft,
  validateTemplateEdit,
  validateTemplateSend,
} from "@eccos/core/template-rules";
import { z } from "zod";
import { subscriptionNeeded } from "./billing";
import { offer } from "./next";
import { type McpActor, type ToolDeps, ToolError, defineTool } from "./registry";
import { ownedPhone, ownedWaba, wabaIdInput } from "./scope";

/** The console's recipient rule (`validateRecipient`): digits in international format, or a BSUID. */
const RECIPIENT_PATTERN = /^[0-9]{5,15}$/;
const LIST_LIMIT = 100;

/** Run one of the console's template rules; its first broken rule becomes what the agent fixes. */
function checked<T>(rule: () => T, tool: string): T {
  try {
    return rule();
  } catch (error) {
    const reason = (error as Error).message.replace(/\.$/, "");
    throw new ToolError(`Refused before reaching Meta: ${reason}. Fix it and call ${tool} again.`, "rule_broken");
  }
}

const wabaId = wabaIdInput;
const templateName = z
  .string()
  .regex(TEMPLATE_NAME_PATTERN)
  .describe('Lowercase letters, digits and underscores, e.g. "order_update"; unique per language.');
const language = z.string().regex(LANGUAGE_PATTERN).describe('As Meta writes it, e.g. "en_US", "es", "pt_BR".');
const templateId = z.string().regex(TEMPLATE_ID_PATTERN).describe("The id templates_list returns for this translation.");
const category = z
  .enum(["MARKETING", "UTILITY"])
  .describe("UTILITY for something the customer started (an order, a booking); MARKETING for anything promotional.");

const content = {
  header: z
    .object({ format: z.enum(["image", "video", "document"]), sampleOf: z.object({ name: z.string(), language: z.string() }) })
    .optional()
    .describe("Media header, copied from an existing template."),
  bodyText: z
    .string()
    .describe(
      'Up to 1024 characters. Positional variables from {{1}} without gaps, e.g. "Hi {{1}}, order {{2}} shipped."; named ones are refused. Starting or ending with a variable often gets it rejected.',
    ),
  bodyExamples: z
    .array(z.string())
    .max(MAX_BODY_PARAMS)
    .optional()
    .describe('One realistic value per variable, in order, e.g. ["Ana", "A-1042"]. Required when the body has variables.'),
  footerText: z.string().max(MAX_FOOTER_LENGTH).optional().describe("One static line, no variables."),
  buttons: z
    .array(
      z.object({
        text: z.string().max(MAX_BUTTON_TEXT_LENGTH),
        url: z.string().describe('https. One {{1}} at the end makes it dynamic, e.g. "https://shop.example/track/{{1}}".'),
        exampleUrl: z.string().optional().describe("Required for a dynamic URL, refused for a static one: the URL with an example filled in."),
      }),
    )
    .max(MAX_CREATE_BUTTONS)
    .optional()
    .describe("Link buttons, in order."),
};

const RATE_LIMITED_AT_META = (tool: string) =>
  new ToolError(
    `Meta is rate-limiting template changes for this WhatsApp Business account. Wait a few minutes before calling ${tool} again; do not retry in a loop.`,
    "rate_limited",
  );

const SAMPLE_UNAVAILABLE = () =>
  new ToolError(
    "Could not read the header sample of the template in sampleOf, so nothing was submitted. Check that it has a header of that format with templates_list, or have the person upload the file in the Eccos console.",
    "sample_unavailable",
  );

const metaSaid = (detail: string | null) => (detail ? ` Meta said: "${detail}"` : "");

// --- templates_list ---------------------------------------------------------------------------

const testSend = z.union([
  z.object({
    ready: z.literal(true),
    bodyParamCount: z.number().int(),
    buttonParams: z.array(z.object({ index: z.number().int(), urlPrefix: z.string() })).describe("One entry per dynamic URL button."),
    headerMedia: z.enum(["image", "video", "document"]).nullable(),
  }),
  z.object({ ready: z.literal(false), reason: z.string() }),
]);

const templateRow = z.object({
  id: z.string(),
  name: z.string(),
  language: z.string(),
  status: z.string(),
  category: z.string(),
  rejectedReason: z.string().nullable(),
  quality: z.string().nullable(),
  components: z.array(z.record(z.string(), z.unknown())).describe("As Meta returns them."),
  testSend: testSend.describe("Whether template_send_test can send it, and the parameters it needs."),
});

const str = (value: unknown) => (typeof value === "string" ? value : "");

/** Why a test send cannot build a template, for an agent: core's `reason` is the console's copy. */
function unsupportedReason(rule: TemplateRule): string {
  const why = (() => {
    switch (rule.code) {
      case "authentication":
        return "It is an authentication template, whose one-time code a test send cannot mint.";
      case "carousel":
        return "It has a carousel, which a test send cannot build.";
      case "limited-time-offer":
        return "It has a limited-time offer, which a test send cannot build.";
      case "header-kind":
        return `Its header is a ${rule.kind || "kind"} a test send cannot build.`;
      case "header-parameter":
        return "Its header takes a parameter, which a test send cannot fill in yet.";
      case "button-kind":
        return `It has a ${rule.kind} button, which a test send cannot build.`;
      case "variables-gap":
        return "It numbers its parameters with a gap, so they cannot be lined up.";
      default:
        return "Its variables cannot be lined up with parameters.";
    }
  })();
  return `${why} Send it through the /v1 API instead.`;
}

function testSendOf(row: TemplateListRow): z.input<typeof testSend> {
  if (!canSendTemplate(row.status)) {
    return { ready: false, reason: `Its status is ${str(row.status) || "unknown"}; only an APPROVED template can be sent.` };
  }
  const analysis = analyzeTemplate(row);
  if (analysis.kind === "unsupported") return { ready: false, reason: unsupportedReason(analysis.rule) };
  if (analysis.format === "named") {
    return { ready: false, reason: "It uses named parameters, which a test send cannot fill in yet. Send it through the /v1 API instead." };
  }
  return { ready: true, bodyParamCount: analysis.body.length, buttonParams: analysis.buttons, headerMedia: analysis.headerMedia };
}

type Row = TemplateListRow & {
  rejected_reason?: unknown;
  quality_score?: { score?: unknown };
};

function rowOf(row: Row): z.input<typeof templateRow> {
  const rejected = str(row.rejected_reason).toUpperCase();
  return {
    id: str(row.id),
    name: str(row.name),
    language: str(row.language),
    status: str(row.status).toUpperCase(),
    category: str(row.category).toUpperCase(),
    rejectedReason: rejected && rejected !== "NONE" ? rejected : null,
    quality: str(row.quality_score?.score).toUpperCase() || null,
    components: Array.isArray(row.components) ? (row.components as Record<string, unknown>[]) : [],
    testSend: testSendOf(row),
  };
}

/** One page of Meta's template list: its rows, and the cursor of the next page when there is one. */
function pageOf(data: unknown): { rows: Row[]; nextCursor: string | null } {
  const paging = (data as { paging?: { next?: unknown; cursors?: { after?: unknown } } } | null)?.paging;
  const after = paging?.cursors?.after;
  return { rows: templateRowsOf(data) as Row[], nextCursor: typeof paging?.next === "string" && typeof after === "string" ? after : null };
}

const graphMessage = (error: unknown): string | null => {
  const inner = (error as { error?: { message?: unknown } } | null)?.error;
  if (typeof inner?.message === "string" && inner.message.trim()) return inner.message.trim();
  return typeof error === "string" && error.trim() ? error.trim() : null;
};

export const templatesList = defineTool({
  name: "templates_list",
  action: "view",
  stepUp: false,
  title: "List message templates",
  description: [
    "Lists one WABA's message templates as Meta reports them: id, name, language, review status, rejection reason, quality and components.",
    "testSend says whether template_send_test can send each one and which parameters it needs. Filter by status or name to keep it short.",
  ].join(" "),
  inputSchema: z.object({
    wabaId,
    status: z.enum(["APPROVED", "PENDING", "REJECTED", "PAUSED", "DISABLED", "IN_APPEAL", "LIMIT_EXCEEDED"]).optional(),
    name: z.string().max(512).optional().describe("Only names containing this text."),
    after: z.string().max(512).optional().describe("nextCursor from the previous page."),
  }),
  outputSchema: z.object({
    wabaId: z.string(),
    templates: z.array(templateRow),
    nextCursor: z.string().nullable().describe("Set when Meta has more: pass it as after."),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  run: async (input, actor, deps) => {
    const { gateway } = deps.for("view");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    const name = input.name?.trim().toLowerCase() || undefined;
    const result = await gateway.listTemplates(waba.wabaId, LIST_LIMIT, actor.accountId, {
      ...(name ? { name } : {}),
      ...(input.after ? { after: input.after } : {}),
    });
    if (!result.ok) {
      throw new ToolError(
        offer(deps, actor, `Meta did not return the templates of WABA "${waba.wabaId}".${metaSaid(graphMessage(result.error))} Try again in a minute.`, {
          tool: "numbers_list",
          call: "If Meta says the access token is invalid or expired, call numbers_list to check the number's token.",
        }).detail,
      );
    }
    const { rows, nextCursor } = pageOf(result.data);
    const templates = rows
      .map(rowOf)
      .filter((row) => (input.status ? row.status === input.status : true))
      .filter((row) => (name ? row.name.toLowerCase().includes(name) : true));
    const count = `${templates.length} ${templates.length === 1 ? "template" : "templates"}`;
    return {
      wabaId: waba.wabaId,
      templates,
      nextCursor,
      ...(nextCursor
        ? offer(deps, actor, `${count} on this page; Meta has more.`, {
            tool: "templates_list",
            call: "Call templates_list again with after set to nextCursor for the next page.",
          })
        : offer(deps, actor, `${count}.`)),
    };
  },
});

// --- template_create --------------------------------------------------------------------------

export const templateCreate = defineTool({
  name: "template_create",
  action: "configure",
  stepUp: false,
  title: "Create a message template",
  description: [
    "Submits a new template to Meta for review: a body with positional variables, an optional media header and footer, and up to three link buttons.",
    "A business needs an APPROVED template to message a customer first or after 24 hours of silence. Review takes minutes, at most 24 hours.",
    "A new media file, quick replies and authentication templates cannot be created here.",
  ].join(" "),
  inputSchema: z.object({
    wabaId,
    name: templateName,
    language,
    category,
    ...content,
  }),
  outputSchema: z.object({
    wabaId: z.string(),
    templateId: z.string(),
    name: z.string(),
    language: z.string(),
    status: z.string(),
    category: z.string().describe("The category Meta assigned."),
    categoryChanged: z.boolean(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  audit: (input, output) => ({
    wabaId: output?.wabaId ?? input.wabaId ?? null,
    templateId: output?.templateId ?? null,
    template: input.name,
    language: input.language,
    category: input.category,
  }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("configure");
    const draft = checked(() => validateTemplateDraft(input), "template_create");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    trail.note({ wabaId: waba.wabaId });
    const result = await gateway.createTemplate({ wabaId: waba.wabaId, ...draft }, actor.accountId);
    if (!result.ok) {
      switch (result.code) {
        case "name_taken":
          throw new ToolError(
            offer(
              deps,
              actor,
              `A template named "${input.name}" already exists in ${input.language} on WABA "${waba.wabaId}", or was deleted less than 30 days ago (Meta locks the name). Pick another name.`,
              { tool: "templates_list", call: `Call templates_list with name "${input.name}" to find the existing one.` },
              { tool: "template_edit", call: "To change the existing one instead, call template_edit with its id." },
            ).detail,
            result.code,
          );
        case "invalid":
          throw new ToolError(`Meta refused the template's content.${metaSaid(result.detail)} Fix it and call template_create again.`, result.code);
        case "rate_limited":
          throw RATE_LIMITED_AT_META("template_create");
        case "sample_unavailable":
          throw SAMPLE_UNAVAILABLE();
        default:
          throw new ToolError(`Meta refused the template.${metaSaid(result.detail)} Tell the person if it is not something you can fix.`, result.code);
      }
    }
    const changed = result.category !== input.category;
    return {
      wabaId: waba.wabaId,
      templateId: result.id,
      name: input.name,
      language: input.language,
      status: result.status,
      category: result.category,
      categoryChanged: changed,
      ...offer(
        deps,
        actor,
        `Meta is reviewing it.${changed ? ` Meta assigned it ${result.category}, not ${input.category}.` : ""}`,
        { tool: "templates_list", call: `Call templates_list with name "${input.name}" until its status is APPROVED or REJECTED (with rejectedReason).` },
        { tool: "template_send_test", call: "Once it is APPROVED, call template_send_test to try it." },
      ),
    };
  },
});

// --- template_edit ----------------------------------------------------------------------------

const EDITABLE = new Set(["REJECTED", "PAUSED"]);
/** Meta's name filter matches substrings, so the translation may sit a few pages in; past this, fail closed. */
const EDIT_STATUS_PAGES = 10;

const STATUS_UNKNOWN = () =>
  new ToolError("Could not read the template's status at Meta, so nothing was edited. Try again in a minute.", "status_unknown");

/** Only a template that is not in use is edited here: its status must be read, and be REJECTED or PAUSED. */
async function refuseUnlessEditable(
  deps: ToolDeps,
  actor: McpActor,
  wabaId: string,
  input: { templateId: string; name: string; language: string },
): Promise<void> {
  const { gateway } = deps.for("view");
  let after: string | undefined;
  for (let page = 0; page < EDIT_STATUS_PAGES; page++) {
    const listed = await gateway.listTemplates(wabaId, LIST_LIMIT, actor.accountId, { name: input.name, ...(after ? { after } : {}) });
    if (!listed.ok) throw STATUS_UNKNOWN();
    const { rows, nextCursor } = pageOf(listed.data);
    const row = rows.find(
      (candidate) => str(candidate.id) === input.templateId && candidate.name === input.name && candidate.language === input.language,
    );
    if (row) {
      const status = str(row.status).toUpperCase();
      if (EDITABLE.has(status)) return;
      throw new ToolError(
        `Template "${input.name}" (${input.language}) is ${status || "of unknown status"}, so it is not edited here: only a REJECTED or PAUSED one is. An APPROVED template may be in use; edit it in the Eccos console. Nothing was edited.`,
        "template_in_use",
      );
    }
    // Not listed at all: Meta answers not_found for the edit itself.
    if (nextCursor === null) return;
    after = nextCursor;
  }
  throw STATUS_UNKNOWN();
}

export const templateEdit = defineTool({
  name: "template_edit",
  action: "configure",
  stepUp: false,
  title: "Edit a message template",
  description: [
    "Replaces the whole content of one translation of a REJECTED or PAUSED template (anything left out is removed; keep a media",
    "header with sampleOf naming the template itself); its name and language stay, and Meta limits how often. The edit goes back to review. Use it to fix a REJECTED template instead of creating a new name. An",
    "APPROVED template may be in use, so it is edited in the Eccos console, not here.",
  ].join(" "),
  inputSchema: z.object({
    wabaId,
    templateId,
    name: templateName.describe("The template's current name."),
    language: language.describe("The translation's language."),
    category: category.optional().describe("Omit to keep it."),
    ...content,
  }),
  outputSchema: z.object({
    wabaId: z.string(),
    templateId: z.string(),
    name: z.string(),
    language: z.string(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  // It overwrites a template that is not in use (rejected or paused); the same edit again changes nothing more.
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  audit: (input, output) => ({
    wabaId: output?.wabaId ?? input.wabaId ?? null,
    template: input.name,
    language: input.language,
    templateId: input.templateId,
  }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("configure");
    const edit = checked(() => validateTemplateEdit(input), "template_edit");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    trail.note({ wabaId: waba.wabaId });
    await refuseUnlessEditable(deps, actor, waba.wabaId, input);
    const result = await gateway.editTemplate({ wabaId: waba.wabaId, ...edit }, actor.accountId);
    if (!result.ok) {
      switch (result.code) {
        case "not_found":
          throw new ToolError(
            offer(deps, actor, `WABA "${waba.wabaId}" has no template with id "${input.templateId}" named "${input.name}" in ${input.language}.`, {
              tool: "templates_list",
              call: "Call templates_list and pass the id, name and language of one row.",
            }).detail,
            result.code,
          );
        case "invalid":
          throw new ToolError(
            `Meta refused the edit: the content breaks its format rules, or the template's status changed and it can no longer be edited.${metaSaid(result.detail)}`,
            result.code,
          );
        case "rate_limited":
          throw RATE_LIMITED_AT_META("template_edit");
        case "sample_unavailable":
          throw SAMPLE_UNAVAILABLE();
        default:
          throw new ToolError(
            `Meta refused the edit.${metaSaid(result.detail)} Meta limits how often a template can be edited; if that is the reason, try again tomorrow.`,
            result.code,
          );
      }
    }
    return {
      wabaId: waba.wabaId,
      templateId: input.templateId,
      name: input.name,
      language: input.language,
      ...offer(deps, actor, "Meta reviews the new content.", {
        tool: "templates_list",
        call: `Call templates_list with name "${input.name}" until its status is APPROVED.`,
      }),
    };
  },
});

// --- template_delete --------------------------------------------------------------------------

export const templateDelete = defineTool({
  name: "template_delete",
  action: "configure",
  stepUp: false,
  sensitive: true,
  title: "Delete a message template",
  description: [
    "Deletes one translation of a template at Meta; its other languages stay. It cannot be undone: sends that use it fail, and Meta locks",
    "the name in that language for 30 days. Confirm with the person first. To fix a template, use template_edit.",
  ].join(" "),
  inputSchema: z.object({
    wabaId,
    templateId,
    name: templateName.describe("The template's name, as templates_list shows it."),
  }),
  outputSchema: z.object({
    wabaId: z.string(),
    templateId: z.string(),
    name: z.string(),
    deleted: z.literal(true),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  audit: (input, output) => ({
    wabaId: output?.wabaId ?? input.wabaId ?? null,
    template: input.name,
    templateId: input.templateId,
  }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("configure");
    const waba = await ownedWaba(deps, actor, input.wabaId);
    trail.note({ wabaId: waba.wabaId });
    const result = await gateway.deleteTemplate({ wabaId: waba.wabaId, name: input.name, templateId: input.templateId }, actor.accountId);
    if (!result.ok) {
      throw new ToolError(
        offer(deps, actor, `Meta did not delete template "${input.name}" (id "${input.templateId}") on WABA "${waba.wabaId}".${metaSaid(result.detail)}`, {
          tool: "templates_list",
          call: "Call templates_list to check that the id and name belong to the same row.",
        }).detail,
        result.code,
      );
    }
    return {
      wabaId: waba.wabaId,
      templateId: input.templateId,
      name: input.name,
      deleted: true as const,
      detail: `Template "${input.name}" (id "${input.templateId}") is deleted.`,
      nextTool: null,
    };
  },
});

// --- template_send_test -----------------------------------------------------------------------

/** The console's `validateRecipient`: a BSUID verbatim, or a pasted number reduced to digits. */
function recipient(value: string): string {
  if (isBsuid(value.trim())) return value.trim();
  const to = value.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  if (!RECIPIENT_PATTERN.test(to)) {
    throw new ToolError(
      'to must be a phone number in international format, 5 to 15 digits with the country code, e.g. "+34 600 000 011", or a BSUID such as "US.13491208655302741918".',
      "invalid_recipient",
    );
  }
  return to;
}

/** Why the send cannot match the approved template, checked with the console's own analysis before any money is spent. */
function mismatch(
  ready: Extract<z.input<typeof testSend>, { ready: true }>,
  body: string[],
  buttons: { index: number }[],
  media: TemplateHeaderMedia | undefined,
) {
  if (body.length !== ready.bodyParamCount) return `it takes exactly ${ready.bodyParamCount} bodyParams and ${body.length} were given`;
  const slots = ready.buttonParams
    .map((slot) => slot.index)
    .sort()
    .join(",");
  if (
    buttons
      .map((button) => button.index)
      .sort()
      .join(",") !== slots
  ) {
    return ready.buttonParams.length === 0
      ? "it has no dynamic URL button, so it takes no buttonParams"
      : `it takes one buttonParams entry for each dynamic URL button, at index ${slots}`;
  }
  if (ready.headerMedia === null && media) return "its header carries no media, so it takes no headerMedia";
  if (ready.headerMedia !== null && media?.format !== ready.headerMedia)
    return `its header is ${ready.headerMedia === "image" ? "an image" : `a ${ready.headerMedia}`}, so it needs headerMedia with format "${ready.headerMedia}" and an https link`;
  return null;
}

export const templateSendTest = defineTool({
  name: "template_send_test",
  action: "send",
  stepUp: false,
  sensitive: true,
  title: "Send a template to one recipient",
  description: [
    "Sends one APPROVED template as a real WhatsApp message to one person. It reaches a real phone and Meta charges the business: send only",
    "to a number the person gave you for testing, and confirm first. templates_list's testSend says which parameters it needs. Pass a new",
    "idempotencyKey per message and reuse it on a retry. Success means Meta accepted it; receipts arrive at the webhook.",
  ].join(" "),
  inputSchema: z.object({
    wabaId,
    phoneNumberId: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .describe("The phone it is sent from, from numbers_list. Omit it when the WABA has exactly one."),
    to: z.string().max(160).describe('International format with the country code, e.g. "+34 600 000 011", or a BSUID.'),
    name: templateName,
    language,
    bodyParams: z.array(z.string()).max(MAX_BODY_PARAMS).optional().describe("Values for {{1}}..{{n}}, in order, one line each."),
    buttonParams: z
      .array(z.object({ index: z.number().int(), text: z.string() }))
      .max(MAX_BUTTON_PARAMS)
      .optional()
      .describe("One per dynamic URL button: its index and the text that completes its URL."),
    headerMedia: z
      .object({ format: z.enum(["image", "video", "document"]), link: z.string() })
      .optional()
      .describe("Only for a media header: its format and a public https link."),
    idempotencyKey: z.string().uuid().optional().describe("A UUID per intended message; a retry with the same key never sends twice."),
  }),
  outputSchema: z.object({
    status: z.literal("accepted"),
    messageId: z.string().describe("Meta's wamid, which status events refer to."),
    wabaId: z.string(),
    phoneNumberId: z.string(),
    name: z.string(),
    language: z.string(),
    detail: z.string(),
    nextTool: z.string().nullable(),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  audit: (input, output) => ({
    wabaId: output?.wabaId ?? input.wabaId ?? null,
    phoneNumberId: output?.phoneNumberId ?? input.phoneNumberId ?? null,
    template: input.name,
    language: input.language,
  }),
  run: async (input, actor, deps, trail) => {
    const { gateway } = deps.for("send");
    const to = recipient(input.to);
    const send = checked(
      () => validateTemplateSend({ ...input, templateName: input.name, languageCode: input.language }),
      "template_send_test",
    );
    const bodyParams = send.bodyParams ?? [];
    const buttonParams = send.buttonParams ?? [];
    const waba = await ownedWaba(deps, actor, input.wabaId, { phoneNumberId: input.phoneNumberId, active: true });
    trail.note({ wabaId: waba.wabaId });
    const phoneNumberId = ownedPhone(deps, actor, waba, input.phoneNumberId);
    trail.note({ phoneNumberId });

    // Meta's name filter matches substrings, so the translation is on this page unless Meta has more.
    const listed = await deps.for("view").gateway.listTemplates(waba.wabaId, LIST_LIMIT, actor.accountId, { name: input.name });
    if (listed.ok) {
      const { rows, nextCursor } = pageOf(listed.data);
      const row = rows.find((candidate) => candidate.name === input.name && candidate.language === input.language);
      if (!row && nextCursor === null) {
        throw new ToolError(
          offer(deps, actor, `WABA "${waba.wabaId}" has no template "${input.name}" in ${input.language}. Nothing was sent.`, {
            tool: "templates_list",
            call: "Call templates_list to see its templates and languages.",
          }).detail,
          "template_not_found",
        );
      }
      if (row) {
        const ready = testSendOf(row);
        if (!ready.ready) {
          throw new ToolError(`Template "${input.name}" (${input.language}) cannot be sent from here: ${ready.reason} Nothing was sent.`, "template_not_sendable");
        }
        const wrong = mismatch(ready, bodyParams, buttonParams, send.headerMedia);
        if (wrong) {
          throw new ToolError(
            `Template "${input.name}" (${input.language}) does not match: ${wrong}. Nothing was sent; fix the arguments and call template_send_test again.`,
            "parameter_mismatch",
          );
        }
      }
    }

    const result = await gateway.sendTemplateTest(
      {
        wabaId: waba.wabaId,
        phoneNumberId,
        to,
        ...send,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        source: "mcp",
      },
      actor.accountId,
    );
    if (result.ok) {
      return {
        status: "accepted" as const,
        messageId: result.messageId,
        wabaId: waba.wabaId,
        phoneNumberId,
        name: input.name,
        language: input.language,
        ...offer(deps, actor, "Meta accepted the message. Delivery and read receipts arrive as status events at the workspace's webhook.", {
          tool: "messages_list",
          call: `Call messages_list with direction outbound and messageId ${result.messageId} to follow its delivery.`,
        }),
      };
    }
    const retrySafely = input.idempotencyKey
      ? "Retry later with the same idempotencyKey, which never sends twice."
      : "Do not send again until the person confirms it did not arrive; next time pass an idempotencyKey so a retry is safe.";
    const say = (fact: string, tool: "numbers_list" | "templates_list", call: string) => offer(deps, actor, fact, { tool, call }).detail;
    const message: Record<typeof result.code, string> = {
      subscription_required: subscriptionNeeded(
        deps,
        actor,
        "Nothing was sent: this workspace has no active subscription, so it cannot send messages. Incoming messages are still received.",
      ).detail,
      account_suspended:
        "Nothing was sent: Eccos suspended this workspace, so it cannot send messages. Do not retry; the workspace owner should contact Eccos support.",
      waba_suspended:
        "Nothing was sent: Eccos suspended this WhatsApp Business account, so it cannot send messages; the workspace's other accounts still can. Do not retry; the workspace owner should contact Eccos support.",
      rate_limited:
        "Nothing was sent: this WhatsApp Business account reached its Eccos send rate limit, which it shares with the API and the console. Wait a minute before sending again, and do not retry in a loop.",
      no_phone: say(
        `Nothing was sent: phone number id "${phoneNumberId}" is no longer registered on WABA "${waba.wabaId}".`,
        "numbers_list",
        "Call numbers_list to see its phones.",
      ),
      recipient_not_allowlisted:
        "Nothing was sent: Meta refused the recipient because this is a Cloud API test number, which only sends to numbers on its allowed list. Ask the person to add the recipient in Meta's WhatsApp Manager (API Setup) or to use a production number.",
      template_not_found: say(
        `Nothing was sent: Meta has no approved translation of "${input.name}" in ${input.language}.`,
        "templates_list",
        "Call templates_list to check its status and languages.",
      ),
      parameter_mismatch: say(
        `Nothing was sent: Meta expected different parameters for "${input.name}".`,
        "templates_list",
        "Call templates_list and pass what its testSend field asks for.",
      ),
      in_progress:
        "Nothing was sent now: an earlier send with this idempotencyKey has not settled, or its outcome is unknown, so it may already have been sent. Ask the person whether it arrived before sending again with a new key.",
      unknown: `Meta did not confirm this send, so it may already have been sent. ${retrySafely}`,
      key_reused: "Nothing was sent: this idempotencyKey was already used for a different message. Use a new UUID for a new message.",
      graph: `Meta refused the send.${metaSaid(result.detail)} Nothing was sent; tell the person if it is not something you can fix.`,
    };
    throw new ToolError(message[result.code], result.code);
  },
});

export const TEMPLATE_TOOLS = [templatesList, templateCreate, templateEdit, templateDelete, templateSendTest] as const;
