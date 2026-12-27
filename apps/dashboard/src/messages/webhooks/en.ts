import type { ReactNode } from "react";
import { formatNumber, plural } from "../../i18n/format";


/** /webhooks: both legs of the plumbing, the forwarding target and the re-subscribe action. */
export const en = {
  page: { title: "Webhooks", kicker: "Integration" },

  /** The header tag, a fact about the target, never a switch. */
  tag: { forwarding: "forwarding", paused: "paused", noTarget: "no target" },

  oneTarget: "One target for the workspace · Every number forwards here unless it has its own",

  facts: {
    label: "Forwarding at a glance",
    lastForward: "Last forward",
    newest: "newest delivery row",
    nothing: "nothing forwarded yet",
    moment: { queued: "queued", finished: "finished" },
    attemptWord: (n: number) => plural("en", n, { one: "attempt", other: "attempts" }),
    took: " · took ",
    attemptsKicker: "Attempts",
    attemptsCaption: "forward attempts",
    attemptsAria: (n: number) => `${n} delivery forward attempts`,
    deliveries: "deliveries",
    noDeliveries: "No deliveries until the number is live.",
    responseTime: "Response time",
    typical: "typical answer (p50)",
    notTimed: "no answers timed yet",
    p95: "p95",
    deliveryWord: (n: number) => plural("en", n, { one: "delivery", other: "deliveries" }),
    signing: "Signing",
    secretSet: "secret set",
    noSecret: "no secret",
    signed: "every delivery is signed",
    unsigned: "deliveries go out unsigned",
  },

  notices: {
    failedAttempts: (failures: number | null) =>
      failures === null || failures <= 0 ? "repeated failed attempts" : `${failures} failed ${failures === 1 ? "attempt" : "attempts"}`,
    waiting: (deadline: string) => `Queued events wait; each is deleted ${deadline}.`,
    retentionDays: (days: number) => `${days} days after it arrived`,
    retentionEnds: "when its retention window ends",
    paused: (until: ReactNode, failed: string, waiting: string): ReactNode[] => [
      "Forwarding paused until ",
      until,
      ` after ${failed}. Then one delivery tests your server, and forwarding resumes if it answers. ${waiting}`,
    ],
    testing: (failed: string, waiting: string) =>
      `Forwarding paused after ${failed}. The pause has ended: the next delivery tests your server, and forwarding resumes if it answers. ${waiting}`,
    slow: (duration: string) =>
      `Your server takes ${duration} to answer its slowest deliveries (p95), over the 2s it should stay under. Answer 2xx as soon as the batch is stored and process it afterwards.`,
    guide: "Read the webhook guide",
  },

  fromMeta: {
    title: "From Meta",
    description: "Where Meta delivers this account's events. Eccos verifies every callback against the app secret before it is queued.",
    callbackUrl: "Callback URL",
    connectedAt: "Connected at",
  },

  reference: {
    title: "Forwarding reference",
    description: "What Eccos sends your server, and what it does when your server does not answer.",
    request: "Request",
    body: "Body",
    firstEvent: "the first event's type",
    firstEventNote: "A batch can carry several; the header names the first.",
    signatureValue: "sha256=<HMAC-SHA256 hex of the raw body>",
    signatureNote: "Sent only while a signing secret is set.",
    idempotencyValue: "the batch's key, the same on every retry",
    accepted: "Accepted",
    acceptedValue: "any 2xx",
    acceptedNote: "Anything else is retried, and so is a timeout.",
    answerTime: "Answer time",
    answerValue: "under 2s",
    answerNote: "Answer 2xx once the batch is stored, then process it. A slow answer holds up the batches behind it.",
    retries: "Retries",
    retriesValue: "6 attempts · 5s to 1h, ×5 each time, ±10% jitter",
    timeout: "Timeout",
    timeoutValue: "5s per attempt",
    pauses: "Pauses",
    pausesValue: "after 5 failures in a row · 30s up to 10min",
    pausesNote:
      "Timeouts, connection errors, 5xx and 429 count. Events wait in the queue; forwarding resumes when a test delivery gets an answer.",
    redirects: "Redirects",
    redirectsValue: "refused",
    redirectsNote: "A 3xx fails the attempt; point the target at the final URL.",
  },

  target: {
    title: "Forwarding target",
    noTarget: "No forwarding target",
    noTargetBody: (retention: string) =>
      `The URL on your server where Eccos sends every message and status as it arrives. You only need one if your own system should receive them; Conversations works without it. Until you set one, events are held: saving a target sends everything still held, and each event is deleted ${retention}.`,
    noTargetBodyRelay: (retention: string) =>
      `The URL on your server where Eccos sends every message and status as it arrives. This workspace keeps no message content, so without a target messages are kept nowhere else: events are held, saving a target sends everything still held, and each event is deleted ${retention}.`,
    url: "Forwarding URL",
    invalid: "Paste the full address of your server, such as https://example.com/webhook. It must be public and start with https://.",
    secret: "Signing secret",
    keepSecret: "leave blank to keep the stored secret",
    noSecretSet: "no secret set",
    generate: "Generate",
    hide: "Hide",
    show: "Show",
    writeOnly: "Write-only · Lost it? set a new one here and on your server — deliveries retry while the two disagree",
    save: "Save",
    saving: "Saving…",
    remove: "Remove target",
    removing: "Removing…",
    cancel: "Cancel",
    saved: "Saved. Forwarding target updated.",
    removed: "Removed. Events are waiting for a target.",
    overrideTitle: "This number's own target",
    overrideBody: "Events from this WhatsApp Business account go here instead of the workspace target.",
    useWorkspace: "Use the workspace target",
    confirmUseWorkspace: "Remove this number's own target and its secret? Its events go to the workspace target from now on, and wait in the queue while there is none.",
    overrideRemoved: "Removed. This number forwards to the workspace target.",
    confirmRemove:
      "Remove the workspace's forwarding target? Numbers without their own target forward nothing afterwards, and their events wait in the queue instead of failing against a destination that is gone. The signing secret is kept.",
  },

  /** What the target gets besides messages, in its panel: a row per switch. */
  besides: {
    heading: "Besides messages, send",
    notices: {
      title: "Template and number notices",
      detail: "A rejected template, a disconnected number…",
      platform: "Always on for a platform.",
    },
    history: {
      title: "Imported history",
      detail: "Past chats that WhatsApp shares when you connect a Business app number.",
      undelivered: (n: number) =>
        plural("en", n, { one: `${formatNumber("en", n)} message of this number did not arrive.`, other: `${formatNumber("en", n)} messages of this number did not arrive.` }),
      retry: "Send again",
    },
    readOnly: "Only owners and admins can change it.",
    failed: "Could not save the change right now. Please try again.",
    guide: "See what arrives",
  },

  /** A platform's return origin: where its connect sessions send customers back. Shown to platforms only. */
  returnOrigin: {
    title: "Return origin",
    body: "Where your customers come back to after connecting WhatsApp through a connect session. One https origin, with no path: every returnUrl you send must be on it.",
    notSet: "No return origin · Connect sessions are refused until you set one",
    label: "Origin",
    invalid: "Use https://host, or https://host:port, with no path.",
    save: "Save origin",
    saved: "Saved. Connect sessions return to this origin.",
    remove: "Remove origin",
    confirmRemove: "Remove the return origin? New connect sessions are refused until you set one, and customers of sessions already open stay on Eccos's page.",
    removed: "Removed. Connect sessions are refused until you set an origin.",
  },

  resubscribe: {
    description: "Re-run the Meta webhook subscription handshake for this app. Use this after changing the callback URL, or if Meta disabled the subscription.",
    action: "Re-subscribe",
    running: "Re-subscribing…",
    done: "Re-subscribed. Meta accepted the webhook subscription.",
  },
};

export type WebhooksCopy = typeof en;
