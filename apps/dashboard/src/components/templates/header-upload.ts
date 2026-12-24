import type { TemplateHeaderMediaFormat } from "@eccos/core/template-rules";
import { friendlyFailure } from "../../lib/failure";
import type { HeaderFile } from "../../lib/header-media";
import type { HeaderDraft } from "../../lib/template-draft";
import type { ErrorCopy } from "../../messages/errors/en";
import type { TemplatesCopy } from "../../messages/templates/en";
import { type Result, uploadHeaderMedia, uploadTemplateSample } from "../../server/gateway";

interface UploadCopy {
  fields: TemplatesCopy["fields"];
  failure: ErrorCopy["failure"];
}

/** What an upload leaves in the header it started from: a new sample, or why there is none. */
export type UploadOutcome = Pick<HeaderDraft, "sample"> | { error: string };

/** The review sample of a template's header. */
export async function uploadHeaderSample(wabaId: string, format: TemplateHeaderMediaFormat, file: File, copy: UploadCopy): Promise<UploadOutcome> {
  const answer = await answerOf(uploadTemplateSample({ data: form({ wabaId, format, file }) }), copy);
  return "error" in answer ? answer : { sample: { handle: answer.handle, fileName: file.name, previewUrl: previewOf(format, file) } };
}

/** The file one send carries, for the number that sends it. */
export async function uploadHeaderFile(
  from: { wabaId: string; phoneNumberId: string },
  format: TemplateHeaderMediaFormat,
  file: File,
  copy: UploadCopy,
): Promise<{ file: HeaderFile } | { error: string }> {
  const answer = await answerOf(uploadHeaderMedia({ data: form({ ...from, format, file }) }), copy);
  return "error" in answer ? answer : { file: { id: answer.id, fileName: file.name, previewUrl: previewOf(format, file) } };
}

function form(fields: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const previewOf = (format: TemplateHeaderMediaFormat, file: File) => (format === "image" ? URL.createObjectURL(file) : null);

async function answerOf<T extends { ok: true }>(
  sent: Promise<Result<T | { ok: false; detail: string | null }>>,
  { fields, failure }: UploadCopy,
): Promise<T | { error: string }> {
  const result = await sent.catch(() => null);
  if (!result) return { error: fields.uploadFailed };
  if (!result.ok) return { error: friendlyFailure(result, fields.uploadFailed, failure) };
  if (!result.data.ok) return { error: result.data.detail ? `${fields.uploadRefused} ${result.data.detail}` : fields.uploadFailed };
  return result.data;
}
