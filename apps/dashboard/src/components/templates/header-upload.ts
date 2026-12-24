import { analyzeHeaderSample, HEADER_SAMPLES, type TemplateHeaderMediaFormat } from "@eccos/core/template-rules";
import type { UploadHeaderMediaResult, UploadTemplateSampleResult } from "@eccos/gateway-contract";
import { friendlyFailure, sendTestFailureCopy } from "../../lib/failure";
import { fitImage } from "../../lib/fit-image";
import type { HeaderFile } from "../../lib/header-media";
import type { HeaderDraft } from "../../lib/template-draft";
import { ruleMessage } from "../../lib/template-rule-copy";
import type { ErrorCopy } from "../../messages/errors/en";
import type { TemplatesCopy } from "../../messages/templates/en";
import { type Result, uploadHeaderMedia, uploadTemplateSample } from "../../server/gateway";

interface UploadCopy {
  templates: TemplatesCopy;
  errors: ErrorCopy;
}

type Refused = { error: string };

/** The review sample of a template's header. */
export async function uploadHeaderSample(
  wabaId: string,
  format: TemplateHeaderMediaFormat,
  file: File,
  copy: UploadCopy,
): Promise<Pick<HeaderDraft, "sample"> | Refused> {
  const answer = await upload(uploadTemplateSample, { wabaId }, format, file, copy);
  return "error" in answer ? answer : { sample: { handle: answer.handle, fileName: file.name, previewUrl: previewOf(format, file) } };
}

/** The file one send carries, for the number that sends it. */
export async function uploadHeaderFile(
  from: { wabaId: string; phoneNumberId: string },
  format: TemplateHeaderMediaFormat,
  file: File,
  copy: UploadCopy,
): Promise<{ file: HeaderFile } | Refused> {
  const answer = await upload(uploadHeaderMedia, from, format, file, copy);
  return "error" in answer ? answer : { file: { id: answer.id, fileName: file.name, previewUrl: previewOf(format, file) } };
}

const previewOf = (format: TemplateHeaderMediaFormat, file: File) => (format === "image" ? URL.createObjectURL(file) : null);

async function upload<R extends UploadTemplateSampleResult | UploadHeaderMediaResult>(
  send: (input: { data: FormData }) => Promise<Result<R>>,
  target: Record<string, string>,
  format: TemplateHeaderMediaFormat,
  original: File,
  { templates: { fields, rules }, errors }: UploadCopy,
): Promise<Extract<R, { ok: true }> | Refused> {
  const file = await fitImage(original, HEADER_SAMPLES[format].maxMb * 1024 * 1024);
  const analysis = analyzeHeaderSample(format, file);
  if (!analysis.ok) return { error: ruleMessage(analysis.rule, rules) };

  const data = new FormData();
  for (const [name, value] of Object.entries({ ...target, format, file })) data.set(name, value);
  const result = await send({ data }).catch(() => null);
  if (!result) return { error: fields.uploadFailed };
  if (!result.ok) return { error: friendlyFailure(result, fields.uploadFailed, errors.failure) };
  const answer = result.data;
  if (answer.ok) return answer as Extract<R, { ok: true }>;
  if ("code" in answer && answer.code) return { error: sendTestFailureCopy(answer.code, null, errors.send).detail };
  return { error: answer.detail ? `${fields.uploadRefused} ${answer.detail}` : fields.uploadFailed };
}
