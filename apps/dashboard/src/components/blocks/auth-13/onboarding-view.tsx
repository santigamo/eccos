import { useContext, useEffect, useState } from "react";
import { createOrganization } from "@/organizations";
import { AuthSplitShell } from "./components/auth";
import { WorkspaceForm } from "./components/workspace-form";
import { ContractContext } from "@/components/dashboard/contract-notice";
import { useMessages } from "@/i18n/context";
import { auth } from "@/messages/auth";
import type { CreateWorkspaceCode } from "@/lib/auth-codes";

/**
 * First-run onboarding on the reui auth-13 split-screen skeleton: the same
 * brand shell as sign-in, but the form column creates the user's workspace
 * (organization + Eccos account via the idempotent provisioning saga). Only
 * reachable with zero organization memberships — the root loader redirects
 * anyone else past it.
 */
export function OnboardingView() {
  const m = useMessages(auth);
  const contract = useContext(ContractContext);
  const [name, setName] = useState("");
  const [error, setError] = useState<CreateWorkspaceCode | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    document.title = m.workspace.tab;
  }, [m]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    let result: Awaited<ReturnType<typeof createOrganization>>;
    try {
      result = await createOrganization({ data: { name: name.trim(), contractVersion: contract?.version } });
    } catch {
      // Thrown client failure (network, non-JSON 5xx): reset pending and show
      // a generic error instead of a stuck button.
      setPending(false);
      setError("retry");
      return;
    }
    setPending(false);
    if (!result.ok) {
      setError(result.code);
      return;
    }
    // Full navigation: the root loader re-runs with the fresh stage and lands
    // inside the app chrome on /numbers, whose empty state is the connect flow.
    window.location.assign("/numbers");
  }

  return (
    <AuthSplitShell>
      <WorkspaceForm
        name={name}
        onNameChange={setName}
        error={error ? m.workspace.errors[error] : null}
        pending={pending}
        onSubmit={onSubmit}
      />
    </AuthSplitShell>
  );
}
