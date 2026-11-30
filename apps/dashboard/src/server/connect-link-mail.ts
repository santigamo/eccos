import { deriveIdempotencyKey, type MailSender } from "../auth/mail";
import type { Locale } from "../i18n/locales";
import type { LinkOutcome } from "../lib/connect-link/api";
import { connectLink } from "../messages/connect-link";

type Reported = Exclude<LinkOutcome["outcome"], "gone" | "state" | "busy"> | "connected_partly";

/**
 * Tells the link's creator how it went, in `locale` (English when none is known: the
 * request that triggers this is the link holder's, so its language is not the creator's).
 * Best effort: mail never fails a connection.
 */
export async function mailLinkOutcome(
  mail: MailSender,
  message: { to: string; workspace: string; url: string; outcome: Reported; unique: string; locale?: Locale },
): Promise<void> {
  const { to, workspace, url, outcome, locale = "en" } = message;
  const words = connectLink[locale].mail;
  const connected = outcome === "connected" || outcome === "connected_partly";
  const template = connected ? "connect-link-connected" : "connect-link-failed";
  try {
    await mail.sendTemplate({
      template,
      locale,
      to,
      variables: connected ? { workspace, url, note: words.notes[outcome] } : { workspace, url, reason: words.reasons[outcome] },
      idempotencyKey: await deriveIdempotencyKey(template, to, message.unique),
    });
  } catch (err) {
    console.error(
      JSON.stringify({ level: "error", area: "connect-link", event: "mail-failed", template, error: err instanceof Error ? err.name : "unknown" }),
    );
  }
}
