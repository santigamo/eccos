import { Hono } from "hono";
import { metaErrorCodes, sendOutcomeUnknown } from "@eccos/core/send";
import { HEADER_SAMPLES, TEMPLATE_ID_PATTERN, isHeaderMediaFormat } from "@eccos/core/template-rules";
import {
  type TemplatesResult,
  createMetaTemplate,
  deleteTemplate,
  editMetaTemplate,
  findTemplate,
  getTemplate,
} from "@eccos/core/templates";
import { type UploadFile, uploadTemplateSample } from "@eccos/core/uploads";
import { ACCOUNT_SUSPENDED } from "../account-suspension";
import { SUBSCRIPTION_REQUIRED } from "../connect-policy";
import { getControlPlaneStub } from "../control-plane-stub";
import { getGatewayStubForWaba } from "../gateway-stub";
import { checkTemplateRate } from "../send-rate-limit";
import { TooLargeError, capped, headerFile } from "../template-samples";
import { type TenantConfig, getAppConfig, tenantConfig } from "../tenant-config";
import { WABA_SUSPENDED } from "../waba-suspension";
import {
  type AppContext,
  type AppEnv,
  type LogMeta,
  SEND_REFUSED,
  SEND_SUSPENDED,
  SEND_WABA_SUSPENDED,
  correlationId,
  logEvent,
  requestedWabaId,
  watched,
} from "./shared";

/** Room for a ten-card carousel; the files travel apart, as handles. */
const MAX_TEMPLATE_BODY_BYTES = 256 * 1024;

/** Meta's own fields. An edit takes no name, language or `allow_category_change`. */
const EDIT_FIELDS = ["category", "components", "parameter_format", "message_send_ttl_seconds"];
const CREATE_FIELDS = ["name", "language", "allow_category_change", ...EDIT_FIELDS];

const SAMPLE_TYPES = Object.values(HEADER_SAMPLES).flatMap(({ types }) => types);

const REFUSALS = {
  [ACCOUNT_SUSPENDED]: { status: 403, body: SEND_SUSPENDED },
  [WABA_SUSPENDED]: { status: 403, body: SEND_WABA_SUSPENDED },
  [SUBSCRIPTION_REQUIRED]: { status: 402, body: SEND_REFUSED },
} as const;

type Status = 200 | 400 | 402 | 403 | 404 | 413 | 429 | 502 | 503;

interface Write {
  accountId: string;
  wabaId: string;
  cfg: TenantConfig;
  /** Logs the outcome and answers it. `meta` never carries template text, examples or handles. */
  answer(status: Status, body: unknown, meta?: LogMeta): Response;
  refuse(status: Status, error: string, reason: string): Response;
}

/** The WABA to write to, under the rules a send has, or the response that ends the request. */
async function openWrite(c: AppContext, event: string): Promise<Write | Response> {
  const cid = correlationId(c);
  const { accountId } = c.get("account");
  const wabaId = requestedWabaId(c).trim();
  const answer: Write["answer"] = (status, body, meta = {}) => {
    logEvent(event, cid, status, { wabaId, ...meta });
    return c.json(body as object, status);
  };
  const refuse: Write["refuse"] = (status, error, reason) => answer(status, { ok: false, error }, { reason });

  const waba = await getControlPlaneStub(c.env).getWabaForSend(accountId, wabaId);
  if (typeof waba === "string") return answer(REFUSALS[waba].status, REFUSALS[waba].body, { reason: waba });
  if (!waba) return refuse(404, "WABA is not configured", "unknown_waba");
  const cfg = tenantConfig(getAppConfig(c.env), {
    wabaId: waba.wabaId,
    phoneNumberId: "",
    metaAccessToken: waba.metaAccessToken,
    fetch: watched(c, waba.wabaId),
  });
  return { accountId, wabaId: waba.wabaId, cfg, answer, refuse };
}

/** Per location and eventually consistent, like the send limit. */
async function rateLimited(c: AppContext, { accountId, wabaId, refuse }: Write): Promise<Response | null> {
  return (await checkTemplateRate(c.env, accountId, wabaId)) ? null : refuse(429, "rate limited", "rate_limited");
}

/** The body's actual bytes, whatever `Content-Length` says. */
async function readBody(c: AppContext, { refuse }: Write, max: number): Promise<ArrayBuffer | Response> {
  const tooLarge = () => refuse(413, "request body is too large", "too_large");
  if (Number(c.req.header("content-length") ?? 0) > max) return tooLarge();
  const { body } = c.req.raw;
  if (!body) return new ArrayBuffer(0);
  try {
    return await new Response(body.pipeThrough(capped(max))).arrayBuffer();
  } catch (error) {
    return error instanceof TooLargeError ? tooLarge() : refuse(400, "invalid body", "invalid_body");
  }
}

/** Meta's template object with only the fields the call takes; Meta validates what they hold. */
async function templateBody(c: AppContext, write: Write, fields: string[]): Promise<Record<string, unknown> | Response> {
  const bytes = await readBody(c, write, MAX_TEMPLATE_BODY_BYTES);
  if (bytes instanceof Response) return bytes;
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return write.refuse(400, "invalid body", "invalid_body");
  const unknown = Object.keys(body).find((key) => !fields.includes(key));
  if (unknown !== undefined) {
    return write.refuse(400, `unsupported field "${unknown}": expected ${fields.join(", ")}`, "unsupported_field");
  }
  return body as Record<string, unknown>;
}

const graphFailure = ({ answer }: Write, { status, error }: { status: number; error: unknown }, body: object = {}) =>
  answer(502, { ok: false, ...body, error }, { httpStatus: status, ...metaErrorCodes(error) });

/** Answers a write that reached Meta: never retried, so one that may have been applied says so. */
function settle(write: Write, sent: TemplatesResult): Response {
  const result = sent.ok && sent.data === null ? { ok: false as const, status: 200, error: null } : sent;
  if (result.ok) return write.answer(200, result.data);
  return graphFailure(write, result, sendOutcomeUnknown(result) ? { outcome: "unknown" } : {});
}

/**
 * The name of a template of THIS WABA. Meta addresses an edit by id alone, and the token may reach
 * other WABAs, so the id must also be the one this WABA lists under that name and language.
 */
async function ownTemplateName(write: Write, templateId: string): Promise<string | Response> {
  const notFound = () => write.refuse(404, "template not found", "unknown_template");
  const read = await getTemplate(write.cfg, templateId, ["name", "language"]);
  if (!read.ok) {
    // Graph's 100 here: no such object, or one this token cannot see.
    return read.status < 500 && metaErrorCodes(read.error).errorCode === 100 ? notFound() : graphFailure(write, read);
  }
  if (read.data === null) return graphFailure(write, { status: 200, error: null });
  const { name, language } = read.data as { name?: unknown; language?: unknown };
  if (typeof name !== "string" || typeof language !== "string") return notFound();
  const found = await findTemplate(write.cfg, name, language, ["id", "name", "language"]);
  if (!found.ok) return graphFailure(write, found);
  return found.template?.id === templateId ? name : notFound();
}

/** Best effort: the change is made at Meta, and a missed drop only lasts the cache lifetime. */
const forget = (c: AppContext, { wabaId }: Write, name: string) =>
  getGatewayStubForWaba(c.env, wabaId).forgetTemplate(name).catch(() => {});

async function createRoute(c: AppContext): Promise<Response> {
  const write = await openWrite(c, "template_create");
  if (write instanceof Response) return write;
  const body = await templateBody(c, write, CREATE_FIELDS);
  if (body instanceof Response) return body;
  return (await rateLimited(c, write)) ?? settle(write, await createMetaTemplate(write.cfg, body));
}

async function editRoute(c: AppContext): Promise<Response> {
  const write = await openWrite(c, "template_edit");
  if (write instanceof Response) return write;
  const body = await templateBody(c, write, EDIT_FIELDS);
  if (body instanceof Response) return body;
  return changeOwn(c, write, (templateId) => editMetaTemplate(write.cfg, templateId, body));
}

async function deleteRoute(c: AppContext): Promise<Response> {
  const write = await openWrite(c, "template_delete");
  if (write instanceof Response) return write;
  return changeOwn(c, write, (hsmId, name) => deleteTemplate(write.cfg, { name, hsmId }));
}

async function changeOwn(
  c: AppContext,
  write: Write,
  change: (templateId: string, name: string) => Promise<TemplatesResult>,
): Promise<Response> {
  const templateId = c.req.param("templateId") ?? "";
  if (!TEMPLATE_ID_PATTERN.test(templateId)) return write.refuse(404, "template not found", "unknown_template");
  const limited = await rateLimited(c, write);
  if (limited) return limited;
  const name = await ownTemplateName(write, templateId);
  if (name instanceof Response) return name;
  const result = await change(templateId, name);
  if (result.ok || sendOutcomeUnknown(result)) await forget(c, write, name);
  return settle(write, result);
}

async function sampleRoute(c: AppContext): Promise<Response> {
  const write = await openWrite(c, "template_sample");
  if (write instanceof Response) return write;
  const appId = getAppConfig(c.env).META_APP_ID;
  if (!appId) return write.refuse(503, "META_APP_ID is not configured", "unconfigured");

  const mimeType = c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  const format = Object.keys(HEADER_SAMPLES).filter(isHeaderMediaFormat).find((key) => HEADER_SAMPLES[key].types.includes(mimeType));
  if (!format) return write.refuse(400, `unsupported Content-Type: expected ${SAMPLE_TYPES.join(", ")}`, "invalid_file");
  // Before the file is read into memory.
  const limited = await rateLimited(c, write);
  if (limited) return limited;
  const bytes = await readBody(c, write, HEADER_SAMPLES[format].maxMb * 1024 * 1024);
  if (bytes instanceof Response) return bytes;
  let file: UploadFile;
  try {
    file = headerFile({ wabaId: write.wabaId, format, mimeType, bytes });
  } catch (error) {
    return write.refuse(400, (error as Error).message, "invalid_file");
  }
  const uploaded = await uploadTemplateSample(write.cfg, appId, file);
  return settle(write, uploaded.ok ? { ok: true, data: uploaded } : uploaded);
}

/** Template writes for an account key. Mount after the `/v1` auth: they read the account it sets. */
export function templateRoutes(): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.post("/v1/wabas/:wabaId/templates", createRoute);
  routes.post("/v1/wabas/:wabaId/templates/:templateId", editRoute);
  routes.delete("/v1/wabas/:wabaId/templates/:templateId", deleteRoute);
  routes.post("/v1/wabas/:wabaId/template-samples", sampleRoute);
  return routes;
}
