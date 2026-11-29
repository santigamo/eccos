import { useState } from "react";
import { Link, useLoaderData } from "@tanstack/react-router";
import { templateRowsOf } from "@eccos/core/template-rules";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "../reui/frame";
import { FailureView } from "../dashboard/failure";
import { GridEmptyState } from "../grid/empty-state";
import { INLINE_LINK, Page } from "../../ui";
import type { Result, TemplatesResult } from "../../server/gateway";
import { useMessages } from "../../i18n/context";
import { peekHandoff } from "../../lib/template-handoff";
import { templates } from "../../messages/templates";
import type { TemplateRecord } from "../../lib/template-view";
import { TemplateEditor, type TemplateEditorProps } from "./template-editor";

/**
 * The authoring routes' shared frame: the template list as loaded, the WABA in
 * scope, and the states that come before the editor (a failed read, no WABA, a
 * name that is not on this account).
 */
export function AuthoringScreen({
  result,
  title,
  ...editor
}: Omit<TemplateEditorProps, "wabaId" | "businessName" | "rows" | "phones"> & { result: Result<TemplatesResult>; title: string }) {
  const root = useLoaderData({ from: "__root__" });
  const m = useMessages(templates);
  // Latched: the editor drops the handoff on mount, and the list may not hold the new name yet.
  const [handedOff] = useState(() => Boolean(editor.name && peekHandoff(editor.name)));
  const ready = root.ok && root.data.stage === "ready" ? root.data.scope : null;
  const wabaId = editor.wabaParam ?? ready?.selectedWabaId;
  const phones = ready?.resources.wabas.find((waba) => waba.wabaId === wabaId)?.phones ?? [];
  const businessName = phones[0]?.displayPhoneNumber || m.authoring.yourBusiness;

  if (!result.ok) {
    return (
      <Page title={title} kicker={m.kicker}>
        <FailureView failure={result} />
      </Page>
    );
  }
  if (!result.data.ok || !wabaId) {
    return (
      <Page title={title} kicker={m.kicker}>
        <Frame variant="default" spacing="sm">
          <FramePanel fit>
            <FrameHeader>
              <FrameTitle>{m.authoring.loadFailedTitle}</FrameTitle>
              <FrameDescription>{m.authoring.loadFailed}</FrameDescription>
            </FrameHeader>
          </FramePanel>
        </Frame>
      </Page>
    );
  }

  const rows = templateRowsOf(result.data.data) as TemplateRecord[];
  const name = editor.name;
  if (editor.mode === "edit" && name && !rows.some((row) => row.name === name) && !handedOff) {
    return (
      <Page title={title} kicker={m.kicker}>
        <GridEmptyState
          label={m.authoring.notFoundLabel}
          description={m.authoring.notFound}
          action={
            <Link to="/templates" search={{ wabaId: editor.wabaParam }} className={`text-sm ${INLINE_LINK}`}>
              {m.authoring.backToTemplates}
            </Link>
          }
        />
      </Page>
    );
  }

  const canOperate = root.ok && "canOperate" in root.data && root.data.canOperate;
  return <TemplateEditor {...editor} wabaId={wabaId} businessName={businessName} rows={rows} phones={phones} canOperate={canOperate} />;
}
