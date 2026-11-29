import type { StepUpReason } from "@eccos/auth-baseline/step-up";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type RefObject } from "react";
import { invalidateRoutes, rootRouteId } from "../../lib/invalidate";
import { useMessages } from "../../i18n/context";
import { registerStepUpPrompt, settleStepUp } from "../../lib/step-up";
import { lockedMessage, twoFactorErrorMessage } from "../../lib/two-factor";
import { type TwoFactorCopy, twoFactor } from "../../messages/two-factor";
import { confirmStepUpCode } from "../../server/step-up";
import { TwoFactorCodeForm } from "../auth/two-factor-code-form";
import { TwoFactorSetup } from "./two-factor";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

/** Check a code against the current session; the message to show, or null when it passed. */
async function verifyOnSession(code: string, backup: boolean, m: TwoFactorCopy["errors"]): Promise<string | null> {
  const result = await confirmStepUpCode({ data: { code, backup } }).catch(() => null);
  if (!result) return m.unavailable;
  if (result.ok) return null;
  switch (result.code) {
    case "unavailable":
      return m.unavailable;
    case "locked":
      return lockedMessage(result.minutes, m);
    case "signed-out":
      return m.signedOut;
    case "used":
      return m.used;
    case "not-enrolled":
      return m.notEnrolled;
    default:
      return twoFactorErrorMessage("INVALID_CODE", m);
  }
}

/**
 * The step-up prompt (task register): the form a refused sensitive action
 * needs, beside the page it was started on. Mounted once in the shell, and
 * again INSIDE any dialog that hosts a sensitive action, so there it opens as
 * that dialog's nested surface instead of a second modal beside it. Call sites
 * reach the innermost one through `withStepUp`.
 */
export function StepUpSheet({
  finalFocus,
}: {
  /** Where focus goes when the sheet closes, for a host whose trigger may be gone by then. */
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const m = useMessages(twoFactor);
  const [reason, setReason] = useState<StepUpReason | null>(null);
  // Enrolling here also stepped the session up. From then on the action that
  // asked is confirmed, however the sheet comes to close.
  const enrolled = useRef(false);

  useEffect(
    () =>
      registerStepUpPrompt((next) => {
        enrolled.current = false;
        setReason(next);
      }),
    [],
  );

  function settle(ok: boolean) {
    // What the shell and the Numbers page know of the user (enrolled,
    // stepped up) is now out of date.
    if (ok) void invalidateRoutes(router, rootRouteId, "/numbers");
    settleStepUp(ok);
  }

  const copy = reason ? m.stepUp[reason] : null;
  return (
    <Sheet
      open={reason !== null}
      onOpenChange={(open) => {
        if (!open) settle(enrolled.current);
      }}
    >
      <SheetContent
        side="right"
        finalFocus={finalFocus}
        className="gap-2 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <SheetHeader className="gap-2">
          <SheetTitle>{copy?.title}</SheetTitle>
          <SheetDescription>{copy?.prompt}</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-4">
          {reason === "totp-required" ? (
            <TwoFactorSetup
              onEnrolled={() => {
                enrolled.current = true;
              }}
              onDone={() => settle(true)}
            />
          ) : reason ? (
            <TwoFactorCodeForm verify={verifyOnSession} onVerified={() => settle(true)} />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
