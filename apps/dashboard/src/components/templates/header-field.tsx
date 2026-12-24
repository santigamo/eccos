import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { analyzeHeaderSample, HEADER_SAMPLES, type TemplateHeaderMediaFormat } from "@eccos/core/template-rules";
import { useMessages } from "../../i18n/context";
import type { HeaderDraft } from "../../lib/template-draft";
import { HEADER_FILE_TYPES, ruleMessage } from "../../lib/template-rule-copy";
import { templates } from "../../messages/templates";
import { MACHINE_CLASS } from "../dashboard/plain-table";

const NONE = "none";
const FORMATS = Object.keys(HEADER_SAMPLES) as TemplateHeaderMediaFormat[];

export function HeaderField({
  header,
  onChange,
  onFile,
}: {
  header: HeaderDraft | null;
  onChange: (header: HeaderDraft | null) => void;
  /** A file the header can take. */
  onFile: (file: File) => void;
}) {
  const m = useMessages(templates);
  const f = m.fields;
  const fileInput = useRef<HTMLInputElement>(null);
  const uploading = Boolean(header?.uploading);
  const sample = header?.sample;

  function take(current: HeaderDraft, file: File) {
    const analysis = analyzeHeaderSample(current.format, file);
    if (analysis.ok) onFile(file);
    else onChange({ ...current, error: ruleMessage(analysis.rule, m.rules) });
  }

  return (
    <div>
      <label htmlFor="template-header" className={`mb-1 block ${MACHINE_CLASS}`}>
        {f.headerOptional}
      </label>
      <Select
        value={header?.format ?? NONE}
        disabled={uploading}
        onValueChange={(value) =>
          onChange(value && value !== NONE ? { format: value as TemplateHeaderMediaFormat, sample: null } : null)
        }
      >
        <SelectTrigger id="template-header" className="w-full max-w-xs rounded-none">
          <SelectValue>{(value: string) => f.headerFormats[value]}</SelectValue>
        </SelectTrigger>
        <SelectContent align="start">
          {[NONE, ...FORMATS].map((value) => (
            <SelectItem key={value} value={value}>
              {f.headerFormats[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {header ? (
        <>
          <div className="mt-3 flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="outline"
              className="rounded-none"
              disabled={uploading}
              aria-busy={uploading}
              aria-describedby="template-header-hint"
              onClick={() => fileInput.current?.click()}
            >
              {uploading ? f.uploading : sample ? f.replaceFile : f.chooseFile}
            </Button>
            <output aria-live="polite" className="min-w-0 truncate text-sm text-muted-foreground">
              {sample && !uploading ? ("handle" in sample ? sample.fileName : f.currentSample) : null}
            </output>
            <input
              ref={fileInput}
              type="file"
              accept={HEADER_SAMPLES[header.format].types.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) take(header, file);
              }}
            />
          </div>
          <p id="template-header-hint" className="m-0 mt-1 max-w-prose text-xs text-pretty text-muted-foreground">
            {f.headerFileHint(HEADER_FILE_TYPES[header.format], HEADER_SAMPLES[header.format].maxMb)}
          </p>
          <output aria-live="polite">
            {header.error ? (
              <p className="m-0 mt-1 max-w-prose text-xs text-pretty text-destructive-foreground">{header.error}</p>
            ) : null}
          </output>
        </>
      ) : null}
    </div>
  );
}
