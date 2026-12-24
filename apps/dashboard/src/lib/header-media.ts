import { MAX_FILE_NAME_LENGTH, type TemplateHeaderMedia, type TemplateHeaderMediaFormat } from "@eccos/core/template-rules";

/** What one send puts in its template's media header: an uploaded file, or a public link. */
export interface HeaderValue {
  link: string;
  file: HeaderFile | null;
  /** The upload in flight, by id: an answer for any other is dropped. */
  uploading?: string;
  /** Why the last file was not taken. */
  error?: string;
}

export interface HeaderFile {
  id: string;
  fileName: string;
  previewUrl: string | null;
}

export type HeaderPatch = (current: HeaderValue) => HeaderValue;

export const NO_HEADER: HeaderValue = { link: "", file: null };

const HTTPS_LINK = /^https:\/\/\S+$/;

/** The request's header, or null when the template has none or nothing usable was given. */
export function headerMediaOf(format: TemplateHeaderMediaFormat | null, { link, file, uploading }: HeaderValue): TemplateHeaderMedia | null {
  if (!format || uploading) return null;
  if (file) {
    const filename = format === "document" ? documentName(file.fileName) : "";
    return { format, id: file.id, ...(filename ? { filename } : {}) };
  }
  return HTTPS_LINK.test(link.trim()) ? { format, link: link.trim() } : null;
}

/** The name the customer sees, without the line breaks a file on disk may carry. */
function documentName(fileName: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: removed on purpose
  return fileName.replace(/[\u0000-\u001f]+/g, " ").trim().slice(-MAX_FILE_NAME_LENGTH).trim();
}

/** The image the preview draws, when there is one. */
export function headerImageOf(format: TemplateHeaderMediaFormat | null, { link, file }: HeaderValue): string | null {
  if (format !== "image") return null;
  return file ? file.previewUrl : HTTPS_LINK.test(link.trim()) ? link.trim() : null;
}

/** Meta keeps an uploaded file for the number it was uploaded for, so another number needs it again. */
export function forAnotherNumber(value: HeaderValue, notice: string): HeaderValue {
  return value.file || value.uploading ? { link: "", file: null, error: notice } : value;
}
