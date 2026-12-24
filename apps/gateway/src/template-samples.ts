import type { MetaAppConfig } from "@eccos/core/config-schema";
import {
  HEADER_SAMPLES,
  type TemplateHeaderInput,
  type TemplateHeaderMediaFormat,
  analyzeHeaderSample,
  isHeaderMediaFormat,
} from "@eccos/core/template-rules";
import { findTemplate, uploadTemplateSample } from "@eccos/core/templates";
import type { UploadTemplateSampleInput } from "@eccos/gateway-contract";

export type HeaderSample =
  | { ok: true; header?: { format: TemplateHeaderMediaFormat; handle: string } }
  | { ok: false; code: "sample_unavailable" }
  | { ok: false; code: "upload_refused"; status: number; error: unknown };

/** Larger samples exist at Meta (a 100 MB document), but not in a Worker's memory. */
const MAX_COPY_BYTES = 32 * 1024 * 1024;

export function sampleUploadRequest(input: UploadTemplateSampleInput): Pick<UploadTemplateSampleInput, "mimeType" | "bytes"> {
  const { format, mimeType, bytes } = input;
  if (!isHeaderMediaFormat(format)) throw new Error("header format must be image, video or document");
  if (!(bytes instanceof ArrayBuffer)) throw new Error("the sample must be a file");
  const analysis = analyzeHeaderSample(format, { type: mimeType, size: bytes.byteLength });
  if (!analysis.ok) throw new Error(analysis.reason);
  return { mimeType, bytes };
}

/** The header as Meta's create and edit calls take it: a `sampleOf` is read back from Meta and uploaded again. */
export async function resolveHeader(cfg: MetaAppConfig, appId: () => string, header: TemplateHeaderInput | undefined): Promise<HeaderSample> {
  if (!header) return { ok: true };
  const { format } = header;
  if ("handle" in header) return { ok: true, header };

  const file = await storedSample(cfg, format, header.sampleOf);
  if (!file) return { ok: false, code: "sample_unavailable" };
  const uploaded = await uploadTemplateSample(cfg, appId(), file);
  if (!uploaded.ok) return { ok: false, code: "upload_refused", status: uploaded.status, error: uploaded.error };
  return { ok: true, header: { format, handle: uploaded.handle } };
}

/** The link comes from Meta's own answer for this WABA, never from the caller. */
async function storedSample(
  cfg: MetaAppConfig,
  format: TemplateHeaderMediaFormat,
  { name, language }: { name: string; language: string },
): Promise<{ mimeType: string; bytes: ArrayBuffer } | null> {
  const found = await findTemplate(cfg, name, language, ["name", "language", "components"]);
  if (!found.ok || !Array.isArray(found.template?.components)) return null;
  const header = (found.template.components as { type?: string; format?: string; example?: { header_handle?: unknown[] } }[]).find(
    (part) => part?.type === "HEADER" && part.format === format.toUpperCase(),
  );
  const link = header?.example?.header_handle?.[0];
  if (typeof link !== "string" || !link.startsWith("https://")) return null;
  try {
    const res = await fetch(link, { signal: AbortSignal.timeout(30_000) });
    const mimeType = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!res.ok || !HEADER_SAMPLES[format].types.includes(mimeType) || Number(res.headers.get("content-length") ?? 0) > MAX_COPY_BYTES) {
      await res.body?.cancel();
      return null;
    }
    const bytes = await res.arrayBuffer();
    return bytes.byteLength > 0 ? { mimeType, bytes } : null;
  } catch {
    return null;
  }
}
