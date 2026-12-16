import type { OwnerBusiness } from "./index";

/**
 * Proactive alerts (eccos-vocc.14): Meta blockers the gateway's cron notices before the
 * customer does. Each is a console banner and one email, at most once per WABA and
 * category every 7 days. Codes and ids only, never message content or a recipient.
 */

export const PROACTIVE_ALERT_CATEGORIES = [
  /** Meta refuses the number's sends with a code in `SEND_BLOCK_CODE_LIST`. */
  "send_blocked",
  /** `#131005` that outlived the 24 h spam restriction, or came without the echo burst behind one. */
  "access_denied",
  /** The forwarding target keeps refusing what Eccos forwards. */
  "webhook_failing",
  /** The WABA is `disconnected` or its provisioning `failed`. */
  "waba_disconnected",
  /** Two connect attempts Meta answered with an error, with no connection since. */
  "connect_failed",
] as const;

export type ProactiveAlertCategory = (typeof PROACTIVE_ALERT_CATEGORIES)[number];

export interface ProactiveAlert {
  category: ProactiveAlertCategory;
  /** Null for an account-wide alert (`connect_failed`). */
  wabaId: string | null;
  /** The WABA's first number, for the copy and the fix link. */
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  /** The Meta code behind it (a block code, `131005`, a connect error), or the disconnect reason. */
  code: string | null;
  raisedAt: number;
  /** The WABA's owner portfolio, where a billing fix is made; absent from an older gateway. */
  ownerBusiness?: OwnerBusiness | null;
}

/** What a dismiss names: the alert raised at `raisedAt`, so a later raise shows again. */
export interface ProactiveAlertRef {
  category: ProactiveAlertCategory;
  wabaId: string | null;
  raisedAt: number;
}
