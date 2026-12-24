import { useEffect, useId, useRef } from "react";
import { Input } from "@/components/ui/input";
import { HEADER_SAMPLES, type TemplateHeaderMediaFormat } from "@eccos/core/template-rules";
import { useMessages } from "../../i18n/context";
import { type HeaderPatch, type HeaderValue, NO_HEADER } from "../../lib/header-media";
import { HEADER_FILE_TYPES } from "../../lib/template-rule-copy";
import { errors } from "../../messages/errors";
import { templates } from "../../messages/templates";
import { FileButton } from "./file-button";
import { uploadHeaderFile } from "./header-upload";

/** The media header of one send: a file, or a public link to it. */
export function SendMediaField({
  format,
  value,
  onChange,
  from,
  label,
  note,
}: {
  format: TemplateHeaderMediaFormat;
  value: HeaderValue;
  onChange: (patch: HeaderPatch) => void;
  from: { wabaId: string; phoneNumberId: string };
  label: string;
  /** Said after the file's limits. */
  note?: string;
}) {
  const m = useMessages(templates);
  const e = useMessages(errors);
  const field = useRef<HTMLFieldSetElement>(null);
  // On a phone the button that found the error can be a screen below it.
  useEffect(() => {
    if (value.error) field.current?.scrollIntoView?.({ block: "nearest" });
  }, [value.error]);
  const id = useId();
  const uploading = Boolean(value.uploading);

  async function take(file: File) {
    const upload = crypto.randomUUID();
    onChange(({ link, file: kept }) => ({ link, file: kept, uploading: upload }));
    const outcome = await uploadHeaderFile(from, format, file, { templates: m, errors: e });
    onChange((current) => {
      if (current.uploading !== upload) return current;
      // The link goes with the file that replaces it, or it would be sent once the file is dropped.
      return "file" in outcome ? { link: "", file: outcome.file } : { link: current.link, file: current.file, error: outcome.error };
    });
  }

  return (
    <fieldset ref={field} aria-label={label} className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0 font-normal">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <FileButton format={format} uploading={uploading} chosen={value.file !== null} describedBy={`${id}-hint`} onFile={take} />
        <output aria-live="polite" className="max-w-full truncate text-sm text-muted-foreground empty:hidden">
          {value.file && !uploading ? value.file.fileName : null}
        </output>
        {value.file && !uploading ? (
          <button
            type="button"
            onClick={() => onChange(() => NO_HEADER)}
            className="shrink-0 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {m.send.removeFile}
          </button>
        ) : null}
      </div>
      <p id={`${id}-hint`} className="m-0 max-w-prose text-xs text-pretty text-muted-foreground">
        {[m.send.fileLimits(HEADER_FILE_TYPES[format], HEADER_SAMPLES[format].maxMb), note].filter(Boolean).join(" ")}
      </p>
      <output aria-live="polite">
        {value.error ? <p className="m-0 max-w-prose text-xs text-pretty text-destructive-foreground">{value.error}</p> : null}
      </output>
      {value.file || uploading ? null : (
        <Input
          type="url"
          inputMode="url"
          autoComplete="off"
          className="w-full max-w-md font-normal"
          aria-label={m.send.linkLabel}
          value={value.link}
          placeholder={m.send.linkPlaceholder}
          onChange={(event) => {
            const link = event.target.value;
            onChange((current) => ({ ...current, link, error: undefined }));
          }}
        />
      )}
    </fieldset>
  );
}
