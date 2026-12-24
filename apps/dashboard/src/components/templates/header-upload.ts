import type { TemplateHeaderMediaFormat } from "@eccos/core/template-rules";
import { friendlyFailure } from "../../lib/failure";
import type { HeaderDraft } from "../../lib/template-draft";
import type { ErrorCopy } from "../../messages/errors/en";
import type { TemplatesCopy } from "../../messages/templates/en";
import { uploadTemplateSample } from "../../server/gateway";

/** What an upload leaves in the header it started from: a new sample, or why there is none. */
export type UploadOutcome = Pick<HeaderDraft, "sample"> | { error: string };

export async function uploadHeaderFile(
  wabaId: string,
  format: TemplateHeaderMediaFormat,
  file: File,
  f: TemplatesCopy["fields"],
  failure: ErrorCopy["failure"],
): Promise<UploadOutcome> {
  const data = new FormData();
  data.set("wabaId", wabaId);
  data.set("format", format);
  data.set("file", file);
  const result = await uploadTemplateSample({ data }).catch(() => null);
  if (!result) return { error: f.uploadFailed };
  if (!result.ok) return { error: friendlyFailure(result, f.uploadFailed, failure) };
  if (!result.data.ok) return { error: result.data.detail ? `${f.uploadRefused} ${result.data.detail}` : f.uploadFailed };
  const previewUrl = format === "image" ? URL.createObjectURL(file) : null;
  return { sample: { handle: result.data.handle, fileName: file.name, previewUrl } };
}
