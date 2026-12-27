import type { MetaAppConfig } from "@eccos/core/config-schema";
import {
  HEADER_SAMPLES,
  type TemplateHeaderInput,
  type TemplateHeaderMediaFormat,
  analyzeHeaderSample,
  isHeaderMediaFormat,
} from "@eccos/core/template-rules";
import { findTemplate } from "@eccos/core/templates";
import { type UploadFile, uploadTemplateSample } from "@eccos/core/uploads";
import type { UploadTemplateSampleInput } from "@eccos/gateway-contract";

export type HeaderSample =
  | { ok: true; header?: { format: TemplateHeaderMediaFormat; handle: string } }
  | { ok: false; code: "sample_unavailable" }
  | { ok: false; code: "graph"; status: number; error: unknown };

/** Larger samples exist at Meta (a 100 MB document), but not in a Worker's memory. */
const MAX_COPY_BYTES = 32 * 1024 * 1024;

/** The file of an upload request, for a sample or to send. */
export function headerFile(input: UploadTemplateSampleInput): UploadFile {
  const { format, mimeType, bytes } = input;
  if (!isHeaderMediaFormat(format)) throw new Error("header format must be image, video or document");
  if (!(bytes instanceof ArrayBuffer)) throw new Error("the header needs a file");
  const analysis = analyzeHeaderSample(format, { type: mimeType, size: bytes.byteLength });
  if (!analysis.ok) throw new Error(analysis.reason);
  return { mimeType, bytes };
}

/** The header as Meta's create and edit calls take it: a `sampleOf` is read back from Meta and uploaded again. */
export async function resolveHeader(cfg: MetaAppConfig, appId: () => string, header: TemplateHeaderInput | undefined): Promise<HeaderSample> {
  if (!header) return { ok: true };
  const { format } = header;
  if ("handle" in header) return { ok: true, header };

  const { name, language } = header.sampleOf;
  const found = await findTemplate(cfg, name, language, ["name", "language", "components"]);
  if (!found.ok) return { ok: false, code: "graph", status: found.status, error: found.error };
  const file = await storedSample(found.template, format);
  if (!file) return { ok: false, code: "sample_unavailable" };
  const uploaded = await uploadTemplateSample(cfg, appId(), file);
  if (!uploaded.ok) return { ok: false, code: "graph", status: uploaded.status, error: uploaded.error };
  return { ok: true, header: { format, handle: uploaded.handle } };
}

/** The link comes from Meta's own answer for this WABA, never from the caller. */
async function storedSample(
  template: Record<string, unknown> | null,
  format: TemplateHeaderMediaFormat,
): Promise<UploadFile | null> {
  if (!Array.isArray(template?.components)) return null;
  const header = (template.components as { type?: string; format?: string; example?: { header_handle?: unknown[] } }[]).find(
    (part) => part?.type === "HEADER" && part.format === format.toUpperCase(),
  );
  const link = header?.example?.header_handle?.[0];
  if (typeof link !== "string" || !link.startsWith("https://")) return null;
  try {
    const res = await fetch(link, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    const mimeType = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!res.ok || !res.body || !HEADER_SAMPLES[format].types.includes(mimeType)) {
      await res.body?.cancel();
      return null;
    }
    const bytes = await new Response(res.body.pipeThrough(capped(MAX_COPY_BYTES))).arrayBuffer();
    return bytes.byteLength > 0 ? { mimeType, bytes } : null;
  } catch {
    return null;
  }
}

export class TooLargeError extends Error {}

/** Counts the bytes: a CDN answer or a request may declare no length. */
export function capped(max: number): TransformStream<Uint8Array, Uint8Array> {
  let seen = 0;
  return new TransformStream({
    transform(chunk, controller) {
      seen += chunk.byteLength;
      if (seen > max) controller.error(new TooLargeError("too large"));
      else controller.enqueue(chunk);
    },
  });
}
