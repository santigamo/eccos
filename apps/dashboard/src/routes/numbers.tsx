import { useRef, useState } from "react";
import { createFileRoute, useLoaderData, useRouter } from "@tanstack/react-router";
import { invalidatePage, invalidateRoutes, rootRouteId } from "../lib/invalidate";
import type { AccountResources, DashboardState } from "../server/gateway";
import { Page } from "../ui";
import { getConnectBlock, type ConnectBlock } from "../server/connect-block";
import { getHeldEvents } from "../server/gateway";
import { HeldReplay } from "../components/dashboard/held-replay";
import { FailureView } from "../components/dashboard/failure";
import { ConnectWizard } from "../components/connect-wizard/connect-wizard";
import { ConnectLinkButton } from "../components/dashboard/connect-link-dialog";
import { NumbersTable } from "../components/dashboard/numbers-table";
import { TestSendingSheet } from "../components/numbers/test-sending-sheet";
import { rootRole } from "../lib/root-role";
import { SubscriptionGate, SubscriptionNotice } from "../components/dashboard/subscription-notice";
import { billableCount } from "../billing/account";
import { blocksSends } from "@eccos/gateway-contract/billing-status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ConnectOutcome,
  normalizeConnectError,
  normalizeConnectSkipped,
  type ConnectOutcomeSearch,
} from "../components/dashboard/connect-outcome";
import type { ConnectFailureCode, HeldEvents } from "@eccos/gateway-contract";
import { selectWaba } from "@eccos/gateway-contract/select-waba";
import { targetMissing } from "../lib/forwarding";
import { normalizeSearchWabaId } from "../lib/search";
import { useMessages } from "../i18n/context";
import { numbers } from "../messages/numbers";

/** Scope selector plus the Embedded Signup outcome the gateway redirects with. */
type NumbersSearch = ConnectOutcomeSearch & { wabaId?: string; test?: string };

export const Route = createFileRoute("/numbers")({
  validateSearch: (search: Record<string, unknown>): NumbersSearch => ({
    wabaId: normalizeSearchWabaId(search.wabaId),
    test: normalizeSearchWabaId(Number.isSafeInteger(search.test) ? String(search.test) : search.test),
    connectError: normalizeConnectError(search.connectError),
    connectSkipped: normalizeConnectSkipped(search.connectSkipped),
  }),
  // What the connect fork owes (the role), and what a pause left held, read with the page, not the shell.
  loader: async () => {
    const [blocked, held] = await Promise.all([
      getConnectBlock(),
      getHeldEvents().catch(() => null),
    ]);
    return { blocked, held: held?.ok ? held.data : null };
  },
  component: NumbersPage,
});

/**
 * The account's WhatsApp numbers, and the one place they get connected.
 *
 * This is also the first screen of a new workspace: with no number yet, the
 * page IS the connect wizard, inside the normal app chrome. Adding a later
 * number opens the add-number dialog instead.
 */
function NumbersPage() {
  const root = useLoaderData({ from: "__root__" });
  const router = useRouter();
  const navigate = Route.useNavigate();
  const { wabaId, test, connectError, connectSkipped } = Route.useSearch();
  const { blocked, held } = Route.useLoaderData();
  const m = useMessages(numbers).page;
  if (!root.ok) {
    return (
      <Page title={m.title} kicker={m.kicker}>
        <FailureView failure={root} />
      </Page>
    );
  }
  const resources = resourcesFor(root.data);
  const flag = "billing" in root.data ? root.data.billing : undefined;
  const billing = flag !== undefined;
  const subscribed = flag?.subscribed === true;
  const canManageBilling = flag?.canManage === true;
  // Absent only on a state that predates the flag; the server refuses a member either way.
  const canConnect = !("canAdminister" in root.data) || root.data.canAdminister;
  const wabas = resources?.wabas ?? [];

  // No account registry, or no number yet: both land on the connect flow, and
  // narrowing here is what lets the populated view below take a non-null
  // registry.
  if (!resources || wabas.length === 0) {
    return (
      <FirstRunNumbersView
        closed={resources?.account?.canAddNumber === false}
        billing={billing}
        subscribed={subscribed}
        canManageBilling={canManageBilling}
        canConnect={canConnect}
        connectError={connectError}
        connectSkipped={connectSkipped}
        blocked={blocked}
      />
    );
  }

  return (
    <NumbersView
      resources={resources}
      // The WABA the root's target read resolved, by the same `selectWaba` call
      // the gateway makes for it, and only when that read confirmed "none".
      nextWabaId={
        targetMissing(root.hasForwardingTarget)
          ? selectWaba(resources.account?.accountId ?? "", wabas, wabaId, false, "any").wabaId
          : undefined
      }
      supportEmail={root.deployment.supportEmail}
      billing={billing}
      subscribed={subscribed}
      canManageBilling={canManageBilling}
      canConnect={canConnect}
      connectError={connectError}
      connectSkipped={connectSkipped}
      blocked={blocked}
      held={held}
      canOperate={rootRole(root)?.canOperate ?? false}
      test={test}
      onTest={(next) => navigate({ search: (prev) => ({ ...prev, test: next }) })}
      onRefresh={async () => void (await invalidateRoutes(router, rootRouteId))}
      onReplayed={async () => void (await invalidatePage(router))}
    />
  );
}

/**
 * The populated /numbers page — the table, and the connect fork behind the
 * page's primary action.
 *
 * On first run the fork is the whole point of the screen and sits centred and
 * alone (`NumbersPage` above). Once numbers exist, adding another is an
 * occasional act, so the same wizard opens in a centred dialog, starting at the path,
 * from the "+ Add number" button in the header's action slot.
 *
 * WHY A CENTRED DIALOG AND NOT A SIDE SHEET, which is what /templates uses for
 * its own header action: the overlay rule in docs/DASHBOARD-DESIGN.md splits
 * them by register, and this one is a DECISION, not a task. It has no fields
 * and no submit — it walks to Meta and its guides — it leaves the page either
 * way, and its consequence copy ("A number on WhatsApp today stops working in
 * the app") is the reason the fork exists as a screen at all. The house
 * sheets are all `sm:max-w-md`, a width that wraps that line. And the list
 * behind is no help here: the number being added is not in the table yet.
 *
 * Router-free so the button's two states render directly in the tests
 * (`tests/numbers-screen.test.tsx`), the same split `SettingsView` uses.
 */
export function NumbersView({
  resources,
  nextWabaId,
  supportEmail,
  billing = false,
  subscribed = false,
  canManageBilling = true,
  canConnect = true,
  connectError,
  connectSkipped,
  blocked,
  held,
  canOperate = false,
  test,
  onTest,
  onRefresh,
  onReplayed,
}: {
  /** The member may send, so Test sending is offered. */
  canOperate?: boolean;
  /** The number whose Test sending sheet is open. */
  test?: string;
  onTest?: (phoneNumberId: string | undefined) => void;
  /** What stops the signed-in user connecting right now, for the add-number fork. */
  blocked?: ConnectBlock | null;
  /** Events stored while the workspace was paused; null when unread. */
  held?: HeldEvents | null;
  resources: AccountResources;
  nextWabaId?: string;
  supportEmail?: string | null;
  /** Whether this console has billing on, so a closed workspace can be pointed at it. */
  billing?: boolean;
  /** A subscription still exists, so billing opens its portal instead of a checkout. */
  subscribed?: boolean;
  /** The member may start or manage the subscription; resolved server-side from their role. */
  canManageBilling?: boolean;
  /** The member's role may connect numbers; resolved server-side. */
  canConnect?: boolean;
  connectError?: ConnectFailureCode;
  connectSkipped?: number;
  /** Re-read the loader after the table's re-check changed something. */
  onRefresh?: () => void | Promise<void>;
  /** Re-read the page after a replay emptied the held backlog. */
  onReplayed?: () => void | Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const m = useMessages(numbers).page;
  /**
   * True between `FB.login` and its callback — Meta's popup is open and the
   * fork still owns the `message` listener and the exchange closure.
   *
   * STATE, not a ref: it feeds `disablePointerDismissal`, which is read during
   * render, so a ref would leave the backdrop dismissible for the whole time
   * it is supposed to be refused.
   */
  const [busy, setBusy] = useState(false);
  // A replay waits for the pause to end: the gateway would only hold the backlog again.
  const paused = resources.account ? blocksSends(resources.account.billingStatus) : false;
  // Said only inside the add-number dialog, when a second number is asked for;
  // a paused workspace already has the pause banner and its one CTA above the page.
  // With billing on the wizard's own readiness notice says it, before Meta opens.
  const notice = (className?: string) =>
    resources.account?.canAddNumber === false && !billing ? (
      <SubscriptionNotice
        billing={billing}
        subscribed={subscribed}
        canManage={canManageBilling}
        numbers={billableCount(resources.wabas)}
        reconnect={resources.wabas.length > 0}
        canSend={!blocksSends(resources.account.billingStatus)}
        className={className}
      />
    ) : null;
  const outcome = (
    <ConnectOutcome
      connectError={connectError}
      connectSkipped={connectSkipped}
      billing={billing}
      canManageBilling={canManageBilling}
    />
  );
  const testing = test ? findPhone(resources, test) : null;
  return (
    <Page
      title={m.title}
      kicker={m.kicker}
      actions={
        <>
          {resources.account?.canAddNumber === false || !canConnect ? null : (
            <ConnectLinkButton onConnectSelf={() => setAdding(true)} />
          )}
          <AddNumberButton expanded={adding} onToggle={setAdding} />
        </>
      }
    >
      {outcome}
      {!paused && held && held.events > 0 ? <HeldReplay held={held} canReplay={canConnect} onReplayed={onReplayed} /> : null}
      <div className="flex flex-col gap-6">
        {/* The table owns the re-check action; re-reading the loader after one
            lands is the view's job, since the page owns the data. */}
        <NumbersTable
          resources={resources}
          nextWabaId={nextWabaId}
          supportEmail={supportEmail}
          onRefresh={onRefresh}
          canRemove={canConnect}
          onReconnect={canConnect ? () => setAdding(true) : undefined}
          onTest={canOperate ? onTest : undefined}
        />
      </div>
      {testing && canOperate ? (
        <TestSendingSheet
          key={testing.phone.phoneNumberId}
          waba={testing.waba}
          phone={testing.phone}
          onOpenChange={(open) => (open ? undefined : onTest?.(undefined))}
          onSettled={() => void onRefresh?.()}
        />
      ) : null}
      {test && canOperate && !testing ? (
        <output className="mt-4 block text-sm text-muted-foreground">
          {m.notConnected(test)}
        </output>
      ) : null}
      {/* Mounted only while open, so a previous attempt's inline error never
          greets the next one — the same remount-per-opening idiom /templates
          uses for its sheets. */}
      {adding ? (
        <AddNumberDialog
          open
          onOpenChange={(next) => {
            setAdding(next);
            if (!next) setBusy(false);
          }}
          busy={busy}
          onBusyChange={setBusy}
          blocked={blocked}
          notice={notice("mb-0")}
          canConnect={canConnect}
          canManageBilling={canManageBilling}
        />
      ) : null}
    </Page>
  );
}

/**
 * The first-run /numbers page, router-free so tests render it directly.
 * Hides the connection-link action while Meta's window is open so nothing in
 * the header competes with an attempt in progress.
 */
export function FirstRunNumbersView({
  closed,
  billing = false,
  subscribed = false,
  canManageBilling = true,
  canConnect = true,
  connectError,
  connectSkipped,
  blocked,
  busy: initialBusy = false,
}: {
  closed: boolean;
  billing?: boolean;
  subscribed?: boolean;
  canManageBilling?: boolean;
  canConnect?: boolean;
  connectError?: ConnectFailureCode;
  connectSkipped?: number;
  blocked?: ConnectBlock | null;
  /** Test seam for rendering an in-progress Meta window directly. */
  busy?: boolean;
}) {
  const [busy, setBusy] = useState(initialBusy);
  const m = useMessages(numbers).page;
  const outcome = (
    <ConnectOutcome
      connectError={connectError}
      connectSkipped={connectSkipped}
      billing={billing}
      canManageBilling={canManageBilling}
    />
  );
  return (
    <Page
      title={m.firstRunTitle}
      kicker={m.firstRunKicker}
      actions={closed || !canConnect || busy ? undefined : <ConnectLinkButton />}
    >
      {/* Centred and LIFTED, the house treatment for a single-purpose frame
          — the same one `/workspaces/new` uses, and for the same reason: on a
          tall viewport a top-anchored panel leaves the eye and the cursor far
          apart. `pb-[10vh]` is what raises it; `items-center` alone would
          sink it to the true middle, which reads as floating, and the old
          `pt-16` pinned it to the top of a mostly empty column instead.

          This applies ONLY to first run. In the populated view below, the
          same fork opens in a centred dialog from the page's primary action,
          because there it is an occasional decision over a working page
          rather than the whole point of the screen. Same fork, two
          containers, and the difference between them is real: this screen
          exists to be acted on and has nothing behind it to go back to,
          which is also why it is the one that must NOT be dismissible. */}
      <div className="flex flex-1 items-center justify-center pb-[10vh]">
        <div className="flex w-full max-w-3xl flex-col gap-6">
          {outcome}
          <FirstRunConnect
            closed={closed}
            billing={billing}
            subscribed={subscribed}
            canManageBilling={canManageBilling}
            canConnect={canConnect}
            blocked={blocked}
            onBusyChange={setBusy}
          />
          {/* NOTHING POINTS AT THE PASTED-TOKEN PATH FROM HERE, on purpose.
              A sentence used to send operators to it in Settings; it is now
              an unlisted route (`numbers_.attach-token.tsx`) precisely so the
              customers it can never serve — every token not issued by this
              deployment's own Meta app — stop being offered a form that can
              only refuse them. Re-pointing that sentence at the new URL would
              make the route discoverable again and undo the decision, so it
              was removed rather than moved. */}
        </div>
      </div>
    </Page>
  );
}

/**
 * First run. A closed workspace has nothing to reconnect, so the gateway would
 * refuse whatever Meta returned: it is stopped here, before Meta's window. With
 * billing on that means the subscription; without it the fork stays, switched off.
 */
export function FirstRunConnect({
  closed,
  billing,
  subscribed = false,
  canManageBilling = true,
  canConnect = true,
  blocked,
  onBusyChange,
}: {
  closed: boolean;
  billing: boolean;
  subscribed?: boolean;
  canManageBilling?: boolean;
  canConnect?: boolean;
  /** What stops the signed-in user connecting right now: a role that may not. */
  blocked?: ConnectBlock | null;
  onBusyChange?: (busy: boolean) => void;
}) {
  const m = useMessages(numbers).page;
  if (closed && billing) return <SubscriptionGate subscribed={subscribed} canManage={canManageBilling} />;
  if (!canConnect) return <p className="m-0 text-sm text-muted-foreground">{m.askAnAdmin}</p>;
  return (
    <>
      {closed ? <SubscriptionNotice billing={false} numbers={0} reconnect={false} className="mb-0" /> : null}
      <ConnectWizard closed={closed} blocked={blocked} canManageBilling={canManageBilling} onBusyChange={onBusyChange} />
    </>
  );
}

/**
 * The add-number fork, in the console's DECISION register
 * (docs/DASHBOARD-DESIGN.md → Overlays).
 *
 * DISMISSAL IS THE POINT OF THIS COMPONENT. A plain Base UI dialog closes on
 * Escape and on any outside press, which is right for a fork nobody has
 * committed to — and wrong the moment Meta's popup is open, because closing
 * then unmounts the component holding the `message` listener and the exchange
 * closure: the code exchange still completes, but a failure has nowhere to
 * render and the abandonment event is lost.
 *
 * So while `busy` the surface refuses both ACCIDENTAL dismissals — the
 * backdrop via `disablePointerDismissal`, the keyboard by cancelling any
 * reason that is not `close-press` — and keeps the explicit X working.
 * Refusing that too would trap the operator if Meta's popup never reported
 * back, and being unable to leave is the bug this whole surface came from.
 *
 * `initialFocus` lands on the description, not on the first card: the default
 * would put focus on an irreversible choice, and the sentence it lands on is
 * the one that says the choice locks.
 */
function AddNumberDialog({
  open,
  onOpenChange,
  busy,
  onBusyChange,
  blocked,
  notice,
  canConnect,
  canManageBilling,
}: {
  blocked?: ConnectBlock | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  /** The closed-workspace warning, read before the cards. They stay live: a number already here can be reconnected. */
  notice?: React.ReactNode;
  canConnect: boolean;
  canManageBilling: boolean;
}) {
  const description = useRef<HTMLParagraphElement>(null);
  const m = useMessages(numbers).page;
  return (
    <Dialog
      open={open}
      disablePointerDismissal={busy}
      onOpenChange={(next, details) => {
        if (!next && busy && details.reason !== "close-press") {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogContent initialFocus={description} className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{m.addTitle}</DialogTitle>
          <DialogDescription ref={description} tabIndex={-1}>
            {canConnect ? m.addDescription : m.askAnAdmin}
          </DialogDescription>
        </DialogHeader>
        {canConnect ? (
          <>
            {notice}
            <ConnectWizard inDialog onBusyChange={onBusyChange} blocked={blocked} canManageBilling={canManageBilling} />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The populated page's ONE primary action, in the `Page` header's action
 * slot — level with the title, top right.
 *
 * It used to be a ghost disclosure under the table, which is where an act
 * this occasional goes to be missed: the button read as page furniture, not
 * as the way in. The header slot gives it the place a primary action earns,
 * and the primary variant gives it the weight — the view's only solid
 * button, per the contract's one-primary-per-view rule (everything else on
 * this screen is ghost or outline).
 *
 * IT STAYS MOUNTED WHILE THE DIALOG IS OPEN. It used to unmount, on the
 * reasoning that two ways into one flow ask "which do I use?" — but the fork
 * was an inline panel then, sitting in the page beside its own trigger. Behind
 * a backdrop the question does not arise, and unmounting the trigger cost real
 * things: the operator lost the only affordance that could have read as a way
 * back, and Base UI lost the element to restore focus to on close.
 *
 * `expanded` is still a prop so both states render directly in the tests
 * (`tests/numbers-screen.test.tsx`); it now drives `aria-expanded` and
 * `aria-haspopup` rather than an early return.
 */
export function AddNumberButton({
  expanded,
  onToggle,
}: {
  expanded: boolean;
  onToggle: (expanded: boolean) => void;
}) {
  const m = useMessages(numbers).page;
  return (
    <Button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      onClick={() => onToggle(true)}
    >
      {m.addNumber}
    </Button>
  );
}

function findPhone(resources: AccountResources, phoneNumberId: string) {
  for (const waba of resources.wabas) {
    const phone = waba.phones.find((p) => p.phoneNumberId === phoneNumberId);
    if (phone && waba.status === "active") return { waba, phone };
  }
  return null;
}

/** Both post-organization stages carry the account registry, in two shapes. */
function resourcesFor(state: DashboardState): AccountResources | null {
  if (state.stage === "ready") return state.scope.resources;
  if (state.stage === "account-ready") return state.resources;
  return null;
}