import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { HEADER_SAMPLES, type TemplateHeaderMediaFormat } from "@eccos/core/template-rules";
import { useMessages } from "../../i18n/context";
import { templates } from "../../messages/templates";

/** Picks a file for a media header. The rules on it are the caller's. */
export function FileButton({
  format,
  uploading,
  chosen,
  describedBy,
  onFile,
}: {
  format: TemplateHeaderMediaFormat;
  uploading: boolean;
  /** There is a file already, so this replaces it. */
  chosen: boolean;
  describedBy: string;
  onFile: (file: File) => void;
}) {
  const f = useMessages(templates).fields;
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="rounded-none"
        disabled={uploading}
        aria-busy={uploading}
        aria-describedby={describedBy}
        onClick={() => input.current?.click()}
      >
        {uploading ? f.uploading : chosen ? f.replaceFile : f.chooseFile}
      </Button>
      <input
        ref={input}
        type="file"
        accept={HEADER_SAMPLES[format].types.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}
