import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { analyzeHeaderSample, HEADER_SAMPLES, type TemplateHeaderMediaFormat } from "@eccos/core/template-rules";
import { useMessages } from "../../i18n/context";
import { failureCopy } from "../../lib/failure";
import type { HeaderDraft } from "../../lib/template-draft";
import { HEADER_FILE_TYPES, ruleMessage } from "../../lib/template-rule-copy";
import { errors } from "../../messages/errors";
import { templates } from "../../messages/templates";
import { uploadTemplateSample } from "../../server/gateway";
import { MACHINE_CLASS } from "../dashboard/plain-table";

const NONE = "none";
const FORMATS = Object.keys(HEADER_SAMPLES) as TemplateHeaderMediaFormat[];

/** Patches the latest header, since an upload outlives the render that started it. */
export type HeaderPatch = (current: HeaderDraft | null) => HeaderDraft | null;

export function HeaderField({
  header,
  wabaId,
  onChange,
}: {
  header: HeaderDraft | null;
  wabaId: string;
  onChange: (patch: HeaderPatch) => void;
}) {
  const m = useMessages(templates);
  const e = useMessages(errors);
  const f = m.fields;
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function upload(format: TemplateHeaderMediaFormat, file: File) {
    const analysis = analyzeHeaderSample(format, file);
    if (!analysis.ok) {
      setRefusal(ruleMessage(analysis.rule, m.rules));
      return;
    }
    setRefusal(null);
    setUploading(true);
    onChange(() => ({ format, sample: null }));
    const data = new FormData();
    data.set("wabaId", wabaId);
    data.set("format", format);
    data.set("file", file);
    const result = await uploadTemplateSample({ data }).catch(() => null);
    setUploading(false);
    if (!result?.ok) {
      setRefusal(result ? failureCopy(result, e.failure).detail : f.uploadFailed);
      return;
    }
    if (!result.data.ok) {
      setRefusal([f.uploadRefused, result.data.detail].filter(Boolean).join(" "));
      return;
    }
    const { handle } = result.data;
    const previewUrl = format === "image" ? URL.createObjectURL(file) : null;
    onChange((current) =>
      current?.format === format && !current.sample ? { format, sample: { handle, fileName: file.name, previewUrl } } : current,
    );
  }

  const sample = header?.sample;
  return (
    <div>
      <label htmlFor="template-header" className={`mb-1 block ${MACHINE_CLASS}`}>
        {f.headerOptional}
      </label>
      <Select
        value={header?.format ?? NONE}
        disabled={uploading}
        onValueChange={(value) => {
          setRefusal(null);
          onChange(() => (value && value !== NONE ? { format: value as TemplateHeaderMediaFormat, sample: null } : null));
        }}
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
            {sample ? (
              <span className="min-w-0 truncate text-sm text-muted-foreground">
                {"handle" in sample ? sample.fileName : f.currentSample}
              </span>
            ) : null}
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
                if (file) void upload(header.format, file);
              }}
            />
          </div>
          <p id="template-header-hint" className="m-0 mt-1 max-w-prose text-xs text-pretty text-muted-foreground">
            {f.headerFileHint(HEADER_FILE_TYPES[header.format], HEADER_SAMPLES[header.format].maxMb)}
          </p>
        </>
      ) : null}
      <output aria-live="polite">
        {refusal ? <p className="m-0 mt-1 max-w-prose text-xs text-pretty text-destructive-foreground">{refusal}</p> : null}
      </output>
    </div>
  );
}
