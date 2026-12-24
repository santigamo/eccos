import { graphBaseUrl, type MetaAppConfig } from "./config-schema";
import type { TemplateHeaderMediaFormat } from "./template-rules";

export type TemplatesResult =
  | { ok: true; data: unknown }
  | { ok: false; status: number; error: unknown };

/** What the public templates route returns: the documented fields, named so the response does
 * not depend on Meta's defaults, and only core ones Meta has no reason to refuse. */
export const TEMPLATE_FIELDS = ["id", "name", "language", "status", "category", "components"] as const;

/** List approved/pending message templates for the configured WABA. */
export async function listTemplates(
  cfg: MetaAppConfig,
  limit = 100,
  options: { fields?: readonly string[]; name?: string; after?: string } = {},
): Promise<TemplatesResult> {
  const wabaId = cfg.META_WABA_ID;
  if (!wabaId) {
    return { ok: false, status: 0, error: "META_WABA_ID is not configured" };
  }
  const query = new URLSearchParams({ limit: String(limit) });
  if (options.fields) query.set("fields", options.fields.join(","));
  if (options.name) query.set("name", options.name);
  if (options.after) query.set("after", options.after);
  const url = `${graphBaseUrl(cfg)}/${wabaId}/message_templates?${query}`;

  let res: Response;
  try {
    res = await (cfg.fetch ?? fetch)(url, {
      headers: { authorization: `Bearer ${cfg.META_ACCESS_TOKEN}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) return { ok: false, status: res.status, error: json };
  return { ok: true, data: json };
}

/** Pages read by {@link findTemplate}: 1,000 rows of one name filter is past any real WABA. */
const FIND_MAX_PAGES = 10;

export type FindTemplateResult =
  | { ok: true; template: Record<string, unknown> | null }
  | { ok: false; status: number; error: unknown };

/**
 * One translation of a template, by exact name and language; `template` is null when there is none.
 * Meta's `name` filter matches substrings (`promo` also lists every `promo_*`), so the list is paged
 * until the translation is found or it ends. `fields` must include `name` and `language`.
 */
export async function findTemplate(
  cfg: MetaAppConfig,
  name: string,
  language: string,
  fields: readonly string[],
): Promise<FindTemplateResult> {
  let after: string | undefined;
  for (let page = 0; page < FIND_MAX_PAGES; page++) {
    const result = await listTemplates(cfg, 100, { fields, name, after });
    if (!result.ok) return result;
    const body = result.data as { data?: unknown; paging?: { next?: unknown; cursors?: { after?: unknown } } } | null;
    const rows = Array.isArray(body?.data) ? (body.data as Record<string, unknown>[]) : [];
    const template = rows.find((row) => row?.name === name && row?.language === language);
    if (template) return { ok: true, template };
    const cursor = body?.paging?.cursors?.after;
    if (typeof body?.paging?.next !== "string" || typeof cursor !== "string") break;
    after = cursor;
  }
  return { ok: true, template: null };
}

/** A message template as the console authors it: an optional media header,
 * static footer and URL buttons, everything the Graph request needs beyond the
 * WABA id and its token. The scope stays the inverse of what "Send test" can
 * build — this layer cannot express a quick-reply, an OTP or an
 * authentication shape. */
export interface CreateTemplateBody {
  name: string;
  language: string;
  category: string;
  /** `handle` is what {@link uploadTemplateSample} returned; Meta refuses a link here. */
  header?: { format: TemplateHeaderMediaFormat; handle: string };
  bodyText: string;
  /** One example value per positional placeholder, in order. */
  examples?: string[];
  /** Static text shown under the body. No placeholders. */
  footerText?: string;
  /** URL buttons only, in order (one `BUTTONS` component, at most three). A
   * `{{n}}` placeholder in `url` makes it dynamic and it then REQUIRES
   * `exampleUrl`; a static URL carries none. */
  buttons?: { text: string; url: string; exampleUrl?: string }[];
}

/**
 * Create one message template on the configured WABA.
 *
 * The mirror image of {@link listTemplates}: same result shape, same 15s
 * timeout, same missing-WABA guard — and the same division of labour, in that
 * this reports what Meta said and never decides what it means. Validation lives
 * with the caller (CLAUDE.md: core stays free of HTTP/routing concerns).
 *
 * Three Meta facts are baked into the request shape:
 *  - `example.body_text` is an **array of arrays** (one inner array per example
 *    set). A flat array is accepted by the create call and then produces
 *    review-doomed templates, so the nesting is asserted in the tests.
 *  - A URL button's `example` is a FLAT array of one URL (not nested like the
 *    body's), and only a dynamic URL (a `{{n}}` inside) carries one.
 *  - No `allow_category_change`: Meta recategorises regardless — it is now the
 *    default behaviour — and the response's `category` is the one that counts.
 *  - No `parameter_format`: POSITIONAL is the default, and positional is the
 *    only shape this authors.
 */
export async function createTemplate(
  cfg: MetaAppConfig,
  input: CreateTemplateBody,
): Promise<TemplatesResult> {
  const wabaId = cfg.META_WABA_ID;
  if (!wabaId) {
    return { ok: false, status: 0, error: "META_WABA_ID is not configured" };
  }
  const body = {
    name: input.name,
    language: input.language,
    category: input.category,
    components: templateComponents(input),
  };

  let res: Response;
  try {
    res = await (cfg.fetch ?? fetch)(`${graphBaseUrl(cfg)}/${wabaId}/message_templates`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${cfg.META_ACCESS_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) return { ok: false, status: res.status, error: json };
  return { ok: true, data: json };
}

export type TemplateComponentsInput = Pick<CreateTemplateBody, "header" | "bodyText" | "examples" | "footerText" | "buttons">;

/** The Graph `components[]` for a console-authored template, shared by create and edit. */
export function templateComponents(input: TemplateComponentsInput): Record<string, unknown>[] {
  const examples = input.examples ?? [];
  const components: Record<string, unknown>[] = [
    ...(input.header
      ? [{ type: "HEADER", format: input.header.format.toUpperCase(), example: { header_handle: [input.header.handle] } }]
      : []),
    {
      type: "BODY",
      text: input.bodyText,
      // A zero-parameter body carries NO `example` key at all: an empty
      // example object is a shape Meta has no reason to accept.
      ...(examples.length > 0 ? { example: { body_text: [examples] } } : {}),
    },
  ];
  // Graph component order: HEADER, BODY, then FOOTER, then BUTTONS. The FOOTER and
  // BUTTONS components only exist when asked for — a body-only template must
  // look exactly as it always did.
  if (input.footerText) {
    components.push({ type: "FOOTER", text: input.footerText });
  }
  if (input.buttons && input.buttons.length > 0) {
    components.push({
      type: "BUTTONS",
      buttons: input.buttons.map((button) => ({
        type: "URL",
        text: button.text,
        url: button.url,
        // A dynamic URL's example is REQUIRED; a static URL carries none.
        ...(button.exampleUrl ? { example: [button.exampleUrl] } : {}),
      })),
    });
  }
  return components;
}

/**
 * Replace the components (and, when given, the category) of one template.
 *
 * Meta has no partial edit: the components sent here REPLACE every component
 * the template had. The caller must have checked that the template id belongs
 * to this WABA — `POST /{template-id}` is not addressed through the WABA.
 */
export async function editTemplate(
  cfg: MetaAppConfig,
  templateId: string,
  input: TemplateComponentsInput & { category?: string },
): Promise<TemplatesResult> {
  const body = {
    ...(input.category ? { category: input.category } : {}),
    components: templateComponents(input),
  };

  let res: Response;
  try {
    res = await (cfg.fetch ?? fetch)(`${graphBaseUrl(cfg)}/${encodeURIComponent(templateId)}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${cfg.META_ACCESS_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) return { ok: false, status: res.status, error: json };
  return { ok: true, data: json };
}

/**
 * Delete ONE translation of a template, by its Graph id (`hsm_id`).
 *
 * `name` travels alongside because Meta's per-translation form requires both.
 * The name-only form of this endpoint deletes **every language** of the
 * template, which is never what a row-level button should do — so this helper
 * has no way to express it.
 */
export async function deleteTemplate(
  cfg: MetaAppConfig,
  input: { name: string; hsmId: string },
): Promise<TemplatesResult> {
  const wabaId = cfg.META_WABA_ID;
  if (!wabaId) {
    return { ok: false, status: 0, error: "META_WABA_ID is not configured" };
  }
  const query = new URLSearchParams({ name: input.name, hsm_id: input.hsmId });

  let res: Response;
  try {
    res = await (cfg.fetch ?? fetch)(`${graphBaseUrl(cfg)}/${wabaId}/message_templates?${query}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${cfg.META_ACCESS_TOKEN}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) return { ok: false, status: res.status, error: json };
  return { ok: true, data: json };
}

export type UploadSampleResult = { ok: true; handle: string } | { ok: false; status: number; error: unknown };

/** Upload a media header's sample through Meta's Resumable Upload API, which is addressed to the app. */
export async function uploadTemplateSample(
  cfg: MetaAppConfig,
  appId: string,
  file: { mimeType: string; bytes: ArrayBuffer },
): Promise<UploadSampleResult> {
  const query = new URLSearchParams({
    file_name: `sample.${file.mimeType.split("/")[1]}`,
    file_length: String(file.bytes.byteLength),
    file_type: file.mimeType,
  });
  const session = await postGraph(cfg, `${appId}/uploads?${query}`, { authorization: `Bearer ${cfg.META_ACCESS_TOKEN}` });
  if (!session.ok) return session;
  const id = (session.data as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !id.startsWith("upload:")) return { ok: false, status: 0, error: "Meta opened no upload session" };

  // This step alone takes the token as `OAuth`, not `Bearer`.
  const upload = await postGraph(cfg, id, { authorization: `OAuth ${cfg.META_ACCESS_TOKEN}`, file_offset: "0" }, file.bytes);
  if (!upload.ok) return upload;
  const handle = (upload.data as { h?: unknown } | null)?.h;
  return typeof handle === "string" && handle ? { ok: true, handle } : { ok: false, status: 0, error: "Meta returned no file handle" };
}

async function postGraph(
  cfg: MetaAppConfig,
  path: string,
  headers: Record<string, string>,
  body?: ArrayBuffer,
): Promise<TemplatesResult> {
  try {
    const res = await (cfg.fetch ?? fetch)(`${graphBaseUrl(cfg)}/${path}`, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(60_000),
    });
    const json = await res.json().catch(() => null);
    return res.ok ? { ok: true, data: json } : { ok: false, status: res.status, error: json };
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }
}
