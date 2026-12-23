import { createFileRoute, useLoaderData, useRouter } from "@tanstack/react-router";
import { invalidatePage, invalidateRoutes, rootRouteId } from "../lib/invalidate";
import { Page } from "../ui";
import {
  getBilling,
  getConversationRetention,
  type BillingState,
  type Failure,
  type Result,
  type StorageModeView,
} from "../server/gateway";
import { FailureView } from "../components/dashboard/failure";
import { SectionsSkeleton } from "../components/dashboard/settings-section";
import { activeWorkspace } from "../lib/workspaces";
import { useMessages } from "../i18n/context";
import { settings } from "../messages/settings";
import { rootRole } from "../lib/root-role";
import { BillingPanel } from "../components/dashboard/billing-panel";
import { ConversationRetentionPanel } from "../components/dashboard/conversation-retention";
import { StorageModePanel } from "../components/dashboard/storage-mode";
import { TwoFactorPanel } from "../components/dashboard/two-factor";
import { WorkspacePanel, type WorkspaceView } from "../components/dashboard/workspace-panel";
import { RoleNote } from "../components/dashboard/role-note";
import { CONFIG_STALE_MS } from "../lib/route-stale";
import { type ConnectedAgents, listConnectedAgents } from "../agent-access";
import { ConnectedAgentsPanel } from "../components/dashboard/connected-agents";

/**
 * Settings: the workspace itself, then billing and conversation history for a
 * role that may administer them, then message storage and the signed-in user's
 * own two-factor authentication, for every role. `requires: "none"`, because nothing here
 * waits on a number.
 */
export const Route = createFileRoute("/settings")({
  staleTime: CONFIG_STALE_MS,
  // Not gated on the role: the root may still be loading or stale. A role the
  // page refuses gets cheap refusals here, and the view does not render them.
  loader: () => Promise.all([getConversationRetention(), getBilling(), listConnectedAgents().catch(() => null)]),
  component: SettingsPage,
  pendingComponent: SettingsPending,
});

function SettingsPending() {
  const m = useMessages(settings).page;
  return (
    <Page title={m.title} kicker={m.kicker}>
      <SectionsSkeleton heights={["h-44", "h-40", "h-36"]} />
    </Page>
  );
}

function SettingsPage() {
  const root = useLoaderData({ from: "__root__" });
  const [retention, billing, connectedAgents] = Route.useLoaderData();
  const router = useRouter();
  const state = root.ok ? root.data : null;
  const accountId =
    state?.stage === "ready"
      ? state.scope.accountId
      : state?.stage === "account-ready"
        ? state.resources.account?.accountId
        : undefined;
  const role = rootRole(root);
  const workspace = root.user ? activeWorkspace(root.user.workspaces, root.user.activeWorkspaceId) : null;
  return (
    <SettingsView
      rootFailure={root.ok ? null : root}
      accountId={accountId}
      workspace={workspace ? { id: workspace.id, name: workspace.name, role: role?.role ?? "" } : null}
      canAdminister={role?.canAdminister}
      billingOn={role?.billing}
      retention={retention}
      storageMode={root.storageMode}
      twoFactorEnabled={root.user?.twoFactorEnabled}
      connectedAgents={connectedAgents}
      billing={billing.ok ? billing.data : null}
      onChanged={() => void invalidatePage(router)}
      // The root holds the name the workspace switcher shows.
      onRenamed={() => void invalidateRoutes(router, rootRouteId)}
      // The root holds the mode every screen reads.
      onStorageChanged={() => invalidateRoutes(router, "/settings", rootRouteId)}
    />
  );
}

/** The page itself, free of router hooks so it can be rendered directly (`tests/settings-screen.test.tsx`). */
export function SettingsView({
  rootFailure,
  accountId,
  workspace,
  canAdminister = false,
  billingOn = false,
  retention,
  storageMode,
  twoFactorEnabled,
  connectedAgents,
  billing,
  onChanged,
  onRenamed,
  onStorageChanged,
}: {
  /** The root read failed: its failure is the page, not a role refusal. */
  rootFailure?: Failure | null;
  accountId?: string;
  workspace?: WorkspaceView | null;
  canAdminister?: boolean;
  /** Billing is on for this deployment, whatever this role may do with it. */
  billingOn?: boolean;
  retention?: Result<number | null>;
  /** Null when it could not be read. */
  storageMode?: StorageModeView | null;
  /** The signed-in user's own; undefined while the root has no user. */
  twoFactorEnabled?: boolean;
  /** The agents the user connected to this workspace; null when they could not be read. */
  connectedAgents?: ConnectedAgents | null;
  /** Null while billing is off, and for a role that may not administer it. */
  billing?: BillingState | null;
  onChanged?: () => void;
  onRenamed?: () => void;
  onStorageChanged?: () => unknown;
}) {
  const m = useMessages(settings);
  return (
    <Page title={m.page.title} kicker={m.page.kicker}>
      {rootFailure ? (
        <FailureView failure={rootFailure} />
      ) : (
        <div className="flex flex-col gap-6">
          {accountId ? (
            <>
              <WorkspacePanel accountId={accountId} workspace={workspace} canRename={canAdminister} onRenamed={onRenamed} />
              {canAdminister ? (
                <>
                  {billing ? <BillingPanel billing={billing} /> : null}
                  {retention ? (
                    <ConversationRetentionPanel retention={retention} relay={storageMode?.mode === "relay"} onChanged={onChanged} />
                  ) : null}
                </>
              ) : (
                <RoleNote copy={{ title: m.adminOnly.title, detail: m.adminOnly.detail(billingOn) }} />
              )}
              {storageMode === undefined || !workspace ? null : (
                <StorageModePanel state={storageMode} organizationId={workspace.id} onChanged={onStorageChanged} />
              )}
            </>
          ) : null}
          {twoFactorEnabled === undefined ? null : <TwoFactorPanel enabled={twoFactorEnabled} />}
          {accountId && connectedAgents ? <ConnectedAgentsPanel list={connectedAgents} onChanged={onChanged} /> : null}
        </div>
      )}
    </Page>
  );
}
