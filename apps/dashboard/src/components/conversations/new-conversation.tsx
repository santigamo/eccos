import { useNavigate, useRouter } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useMessages } from "../../i18n/context";
import { normalizeCustomerId } from "../../lib/customer-id";
import { invalidatePage } from "../../lib/invalidate";
import { conversations } from "../../messages/conversations";
import type { SendTestPhone } from "../templates/send-test-sheet";
import { SendTemplateSheet } from "./send-template-sheet";

interface NewConversationProps {
  wabaId: string;
  linkWabaId: string | null;
  phones: SendTestPhone[];
}

/** Starts a thread with a number that has none yet: an approved template, sent from the first phone. */
export function NewConversation({ wabaId, linkWabaId, phones }: NewConversationProps) {
  const m = useMessages(conversations).newConversation;
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const router = useRouter();
  if (phones.length === 0) return null;

  async function onSent(recipient: string) {
    setOpen(false);
    const waId = normalizeCustomerId(recipient);
    // After the navigation: one still running would cancel this reload.
    if (waId) await navigate({ to: "/conversations", search: { wabaId: linkWabaId ?? undefined, waId } });
    void invalidatePage(router);
  }

  return (
    <>
      <Button type="button" size="sm" className="rounded-none" onClick={() => setOpen(true)}>
        <PlusIcon aria-hidden="true" />
        {m.button}
      </Button>
      <SendTemplateSheet
        open={open}
        onOpenChange={setOpen}
        title={m.button}
        description={m.description}
        wabaId={wabaId}
        phoneNumberId={phones[0]?.phoneNumberId ?? ""}
        phones={phones}
        onSent={onSent}
      />
    </>
  );
}
