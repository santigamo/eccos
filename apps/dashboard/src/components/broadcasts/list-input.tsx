import { useId, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Textarea } from "@/components/ui/textarea";
import {
  isRefusal,
  type ListRefusal,
  type ListTable,
  listRefusalCopy,
  readList,
  readListFile,
} from "../../lib/list-file";
import { useMessages } from "../../i18n/context";
import { broadcasts } from "../../messages/broadcasts";
import { SUPPORT_TIER } from "../dashboard/plain-table";

/**
 * The list before it exists: paste rows from a spreadsheet, or choose or drop a
 * CSV. Paste is the path for Excel users, which is why `.xlsx` is refused with
 * a pointer back here. The list stays in this tab's memory.
 */
export function ListInput({
  maxRows,
  onList,
  onExample,
}: {
  maxRows: number;
  onList: (table: ListTable) => void;
  onExample?: () => void;
}) {
  const m = useMessages(broadcasts);
  const [refusal, setRefusal] = useState<ListRefusal | null>(null);
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const id = useId();

  function take(result: ReturnType<typeof readList>) {
    if (isRefusal(result)) setRefusal(result);
    else onList(result);
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    take(
      readListFile(
        file.name,
        new Uint8Array(await file.arrayBuffer()),
        maxRows,
      ),
    );
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void readFile(event.dataTransfer.files[0]);
  }

  return (
    <div className="flex flex-col gap-3 p-5">
      <label htmlFor={id} className={SUPPORT_TIER}>
        {m.input.paste}
      </label>
      <Textarea
        id={id}
        value={text}
        rows={6}
        placeholder={m.input.placeholder}
        className={`min-h-32 font-mono ${dragging ? "border-ring" : ""}`}
        onChange={(event) => setText(event.target.value)}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData("text/plain");
          if (!pasted.trim()) return;
          event.preventDefault();
          take(readList(pasted, null, maxRows));
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => fileInput.current?.click()}
        >
          {m.input.chooseFile}
        </Button>
        <span className={SUPPORT_TIER}>{m.input.orDrop}</span>
        {text.trim() ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => take(readList(text, null, maxRows))}
          >
            {m.input.useRows}
          </Button>
        ) : null}
        {onExample ? (
          <button
            type="button"
            onClick={onExample}
            className="ml-auto text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {m.input.example}
          </button>
        ) : null}
        <input
          ref={fileInput}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/plain"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            void readFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      <p className={`m-0 ${SUPPORT_TIER}`}>
        {m.input.staysHere}
      </p>
      <output aria-live="polite">
        {refusal ? <Callout tone="error">{listRefusalCopy(refusal, m)}</Callout> : null}
      </output>
    </div>
  );
}
