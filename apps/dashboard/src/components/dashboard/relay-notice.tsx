import { useContext } from "react";
import { Link } from "@tanstack/react-router";
import { GridEmptyState } from "../grid/empty-state";
import { useMessages } from "../../i18n/context";
import { StorageModeContext } from "../../lib/storage-mode";
import { settings } from "../../messages/settings";
import type { SettingsCopy } from "../../messages/settings/en";
import { INLINE_LINK } from "../../ui";

export type RelayScreen = keyof SettingsCopy["relay"]["screens"];

/** The way to the setting, for whoever may change it. */
function SettingLink() {
  const m = useMessages(settings).relay;
  if (!useContext(StorageModeContext)?.canChange) return null;
  return (
    <Link to="/settings" hash="message-storage" className={INLINE_LINK}>
      {m.link}
    </Link>
  );
}

/** Above a screen that still has rows: why they carry no content. Renders nothing unless the workspace is relay-only. */
export function RelayNotice({ screen }: { screen: RelayScreen }) {
  const m = useMessages(settings).relay;
  if (useContext(StorageModeContext)?.mode !== "relay") return null;
  return (
    <p className="m-0 mb-4 max-w-prose text-sm text-pretty text-muted-foreground">
      {m.screens[screen]} <SettingLink />
    </p>
  );
}

/** In place of a screen that has nothing to show in a relay-only workspace. */
export function RelayEmpty({ screen }: { screen: RelayScreen }) {
  const m = useMessages(settings).relay;
  return <GridEmptyState label={m.label} description={m.screens[screen]} action={<SettingLink />} />;
}
