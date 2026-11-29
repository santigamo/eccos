import { useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Page } from "../ui";
import { useMessages } from "../i18n/context";
import { invalidatePage } from "../lib/invalidate";
import { listWorkspaceMembers, type MembersPage } from "../members";
import { members as membersMessages } from "../messages/members";
import type { Failure } from "../server/gateway";
import { FailureView } from "../components/dashboard/failure";
import { MembersTable } from "../components/dashboard/members-table";
import { InvitationsTable } from "../components/dashboard/invitations-table";
import { InviteMemberSheet } from "../components/dashboard/invite-member-sheet";
import { SectionHeading } from "../components/dashboard/plain-table";

export const Route = createFileRoute("/members")({
  loader: () => listWorkspaceMembers(),
  component: MembersRoute,
  pendingComponent: MembersPending,
});

function MembersPending() {
  const m = useMessages(membersMessages).page;
  return (
    <Page title={m.title} kicker={m.kicker}>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
      </div>
    </Page>
  );
}

function MembersRoute() {
  const result = Route.useLoaderData();
  const router = useRouter();
  if (!result.ok) return <MembersView failure={result} />;
  return <MembersView page={result.data} onChanged={() => void invalidatePage(router)} />;
}

/** Router-free so tests render it directly, like `SettingsView` and `NumbersView`. */
export function MembersView({
  page,
  failure,
  onChanged = () => {},
}: {
  page?: MembersPage;
  /** The read's typed failure: a role without `administer`, no workspace chosen, signed out, unreachable. */
  failure?: Failure;
  onChanged?: () => void;
}) {
  const m = useMessages(membersMessages).page;
  const [inviting, setInviting] = useState(false);
  if (!page) {
    return (
      <Page title={m.title} kicker={m.kicker}>
        {failure ? <FailureView failure={failure} /> : null}
      </Page>
    );
  }
  return (
    <Page
      title={m.title}
      kicker={m.kicker}
      actions={
        <Button type="button" aria-haspopup="dialog" aria-expanded={inviting} onClick={() => setInviting(true)}>
          {m.invite}
        </Button>
      }
    >
      <div className="flex flex-col gap-10">
        <section className="flex flex-col gap-3">
          <SectionHeading title={m.title} count={page.members.length} />
          <MembersTable members={page.members} callerRole={page.callerRole} onChanged={onChanged} />
        </section>
        <section className="flex flex-col gap-3">
          <SectionHeading title={m.pending} count={page.invitations.length} />
          <InvitationsTable invitations={page.invitations} onChanged={onChanged} />
        </section>
      </div>
      {inviting ? (
        <InviteMemberSheet
          organizationId={page.organizationId}
          onOpenChange={setInviting}
          onInvited={() => {
            setInviting(false);
            onChanged();
          }}
        />
      ) : null}
    </Page>
  );
}
