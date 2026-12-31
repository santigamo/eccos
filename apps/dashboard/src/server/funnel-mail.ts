import type { BillingStatus, GatewayApi } from "@eccos/gateway-contract";
import type { FunnelMailInput, FunnelMailResult } from "@eccos/gateway-contract/funnel-mail";
import type { ProactiveAlert } from "@eccos/gateway-contract/proactive-alerts";
import { alertLink, alertOwner } from "../lib/proactive-alerts";
import { LOCAL_ORIGIN } from "../auth/config";
import { billingFor } from "../billing/context";
import type { Creem } from "../billing/creem";
import { statusForSubscription } from "../billing/plan";
import { ConsoleMailSender, deriveIdempotencyKey, mailLocale, MailProviderError, type MailSender, type MailTemplate } from "../auth/mail";
import { ReccadoMailSender } from "../auth/mail-reccado";
import { dateLocale } from "../i18n/format";
import type { Locale } from "../i18n/locales";
import { canonicalTimeZone } from "../i18n/time-zones";
import { mail as mailCopy } from "../messages/mail";

/**
 * A ledger row's kind: the gateway's, plus the console's own recovery and not-connected emails. A proactive alert
 * is one row per raise (`alertLedgerKind`), so the same category may mail again a week later,
 * and a cancellation one per subscription.
 */
export type FunnelKind =
  | Exclude<FunnelMailInput["kind"], "proactive_alert" | "cancelled">
  | "recovery"
  | "not_connected"
  | `alert:${string}`
  | `cancelled:${string}`;

/** `alert:<category>:<waba or account>:<raisedAt>`, the gateway's raise. */
export function alertLedgerKind(alert: ProactiveAlert): `alert:${string}` {
  return `alert:${alert.category}:${alert.wabaId ?? "account"}:${alert.raisedAt}`;
}

export interface FunnelDeps {
  db: D1Database;
  mail: MailSender;
  gateway: Pick<GatewayApi, "getOrganizationAccountLink" | "listAccountResources" | "getAccountBilling" | "getConnectLink">;
  /** Null while billing is off. Read only for a cancellation: a half-set billing config throws. */
  creem: () => Pick<Creem, "subscription"> | null;
  /** The console origin every link points at. */
  origin: string;
  now?: () => number;
}

export interface FunnelMailEnv {
  BETTER_AUTH_URL?: string;
  /** Worker secrets: a reccado key whose sending identity is Santi, so replies reach him. */
  FUNNEL_RECCADO_API_KEY?: string;
  FUNNEL_RECCADO_ENDPOINT?: string;
}

/**
 * Real mail only from a production console (an https origin) with the funnel
 * key configured. Everywhere else the console sender only logs, so development
 * and tests never reach a real address.
 */
export function funnelMailSender(env: FunnelMailEnv): MailSender {
  const production = env.BETTER_AUTH_URL?.trim().startsWith("https://");
  if (!production || !env.FUNNEL_RECCADO_API_KEY?.trim()) return new ConsoleMailSender();
  return new ReccadoMailSender({ RECCADO_API_KEY: env.FUNNEL_RECCADO_API_KEY, RECCADO_ENDPOINT: env.FUNNEL_RECCADO_ENDPOINT });
}

export function funnelDeps(env: Cloudflare.Env): FunnelDeps {
  return {
    db: env.DB,
    mail: funnelMailSender(env),
    gateway: env.GATEWAY,
    creem: () => billingFor(env)?.creem ?? null,
    origin: env.BETTER_AUTH_URL?.trim() || LOCAL_ORIGIN,
  };
}

export const NUMBERS_PATH = "/numbers";
/** The setup wizard (`routes/setup.tsx`), where a live test proves the number works. */
export const SETUP_PATH = "/setup";
/** The billing page (eccos-dbb3.7), where the subscription starts. */
export const SUBSCRIBE_PATH = "/billing";

/**
 * The copy names a wall-clock time without a zone, so it is the recipient's stored zone; a user
 * whose browser never reported one gets the customers' usual zone (Spanish small businesses).
 */
export const DEFAULT_MAIL_TIME_ZONE = "Europe/Madrid";
const formats = (locale: Locale, zone: string) => {
  const tag = dateLocale(locale);
  return {
    day: new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", timeZone: zone }),
    date: new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", timeZone: zone }),
    clock: new Intl.DateTimeFormat(tag, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }),
  };
};

/** "Sat 28 Nov" */
export const formatDay = (ms: number, locale: Locale = "en", zone = DEFAULT_MAIL_TIME_ZONE) => formats(locale, zone).day.format(ms).replace(",", "");
/** "28 Nov" */
export const formatDate = (ms: number, locale: Locale = "en", zone = DEFAULT_MAIL_TIME_ZONE) => formats(locale, zone).date.format(ms);
/** "10:42" */
export const formatTime = (ms: number, locale: Locale = "en", zone = DEFAULT_MAIL_TIME_ZONE) => formats(locale, zone).clock.format(ms);
/** "Sat 28 Nov at 10:42" */
export const formatMoment = (ms: number, locale: Locale = "en", zone = DEFAULT_MAIL_TIME_ZONE) =>
  mailCopy[locale].moment(formatDay(ms, locale, zone), formatTime(ms, locale, zone));

const MAY_RECEIVE = new Set(["owner", "admin"]);

export interface Recipient {
  email: string;
  name: string;
  /** The language the user last chose in the console; English until they have. */
  locale: Locale;
  /** The zone the user's browser last reported; `DEFAULT_MAIL_TIME_ZONE` until it has. */
  timeZone: string;
}

/** The workspace's owners and admins with a verified address. */
export async function funnelRecipients(db: D1Database, organizationId: string): Promise<Recipient[]> {
  const { results } = await db
    .prepare(
      `SELECT u."email" AS email, u."name" AS name, u."locale" AS locale, u."timeZone" AS timeZone, m."role" AS role
       FROM "member" m JOIN "user" u ON u."id" = m."userId"
       WHERE m."organizationId" = ? AND u."emailVerified" = 1`,
    )
    .bind(organizationId)
    .all<{ email: string; name: string; locale: string | null; timeZone: string | null; role: string }>();
  return results
    .filter((row) => row.role.split(",").some((role) => MAY_RECEIVE.has(role.trim())))
    .map((row) => {
      const locale = mailLocale(undefined, row.locale);
      const timeZone = canonicalTimeZone(row.timeZone) ?? DEFAULT_MAIL_TIME_ZONE;
      return { email: row.email, name: row.name.trim().split(/\s+/)[0] || mailCopy[locale].fallbackName, locale, timeZone };
    });
}

/** What one recipient's email fills into the template's placeholders, in their language and zone. */
type Compose = (locale: Locale, zone: string) => Record<string, string>;

function compose(input: FunnelMailInput, phone: string | undefined, origin: string): { template: MailTemplate; variables: Compose } {
  const subscribe = new URL(SUBSCRIBE_PATH, origin).href;
  switch (input.kind) {
    case "activated":
      return {
        template: "funnel-activated",
        variables: (locale, zone) => {
          const m = mailCopy[locale].funnel;
          const time = formatTime(input.activatedAt, locale, zone);
          return {
            first_message: input.via === "webhook" ? m.firstMessage.webhook(time) : m.firstMessage.outbound(time),
            phone: phone ?? mailCopy[locale].yourNumber,
            window_ends: formatMoment(input.windowEndsAt, locale, zone),
            url: subscribe,
          };
        },
      };
    case "window_ending":
      return { template: "funnel-window-ending", variables: (locale, zone) => ({ window_ends: formatMoment(input.windowEndsAt, locale, zone), url: subscribe }) };
    case "paused":
      return {
        template: "funnel-paused",
        variables: (locale, zone) => {
          const m = mailCopy[locale].funnel.pausedOpening;
          const number = phone ?? mailCopy[locale].yourNumber;
          return {
            opening: input.reason === "window_ended" ? m.windowEnded(formatTime(input.pausedAt, locale, zone), number) : m.neverActivated(number),
            url: subscribe,
          };
        },
      };
    case "activation_nudge":
      return {
        template: "funnel-activation-nudge",
        variables: (locale) => ({ phone: phone ?? mailCopy[locale].yourNumber, url: new URL(SETUP_PATH, origin).href }),
      };
    case "proactive_alert": {
      const link = alertLink(input.alert);
      const url = new URL(link.to, origin);
      for (const [key, value] of Object.entries(link.search)) if (value) url.searchParams.set(key, value);
      return {
        template: "funnel-alert",
        variables: (locale) => {
          const m = mailCopy[locale].funnel.alert;
          const number = input.alert.displayPhoneNumber ?? mailCopy[locale].yourNumber;
          const owner = alertOwner(input.alert);
          const action = [m.action[input.alert.category], owner && m.owner(owner.name, owner.id)].filter(Boolean).join(" ");
          return { situation: m.situation[input.alert.category](number, input.alert.code), action, url: url.href };
        },
      };
    }
    case "cancelled":
      return { template: "funnel-cancelled", variables: () => ({}) };
    case "never_activated_warning":
      return {
        template: "funnel-never-activated",
        variables: (locale, zone) => ({
          phone: phone ?? mailCopy[locale].yourNumber,
          connected_on: formatDate(input.connectedAt, locale, zone),
          pauses_on: formatDay(input.pausesAt, locale, zone),
          url: new URL(NUMBERS_PATH, origin).href,
        }),
      };
  }
}

function ledgerKind(input: FunnelMailInput): FunnelKind {
  if (input.kind === "proactive_alert") return alertLedgerKind(input.alert);
  if (input.kind === "cancelled") return `cancelled:${input.subscriptionId}`;
  return input.kind;
}

/** The status each email is still true in: once the account subscribes it is stale. `activated` already happened. */
const ONLY_WHILE: Partial<Record<FunnelMailInput["kind"], BillingStatus>> = {
  window_ending: "setup",
  activation_nudge: "setup",
  never_activated_warning: "setup",
  paused: "paused",
};

/** What the gateway calls (eccos-dbb3.2). Idempotent per account and kind. */
export async function sendFunnelEmail(deps: FunnelDeps, input: FunnelMailInput): Promise<FunnelMailResult> {
  const link = await deps.gateway.getOrganizationAccountLink(input.organizationId);
  if (!link || link.status !== "active" || link.accountId !== input.accountId) {
    return { status: "skipped", reason: "not_linked" };
  }
  const stillIn = ONLY_WHILE[input.kind];
  if (stillIn) {
    const billing = await deps.gateway.getAccountBilling(input.accountId);
    if (billing && billing.billingStatus !== stillIn) return { status: "skipped", reason: "subscribed" };
  }
  if (input.kind === "cancelled") {
    // Creem's word, not the stored status: a late webhook or reconcile may have written over an undo.
    const subscription = await deps.creem()?.subscription(input.subscriptionId);
    if (!subscription || statusForSubscription(subscription.status) !== "cancelled") return { status: "skipped", reason: "subscribed" };
  }
  // An alert carries its own number, and the cancellation note names none.
  const phone = input.kind === "proactive_alert" || input.kind === "cancelled" ? undefined : (await deps.gateway.listAccountResources(input.accountId)).phones[0]?.displayPhoneNumber;
  const { template, variables } = compose(input, phone, deps.origin);
  return deliver(deps, { accountId: input.accountId, organizationId: input.organizationId, kind: ledgerKind(input) }, template, variables);
}

/**
 * Sends one funnel email to every recipient, once per account and kind.
 *
 * The ledger row settles only after every send returned, so a throw leaves it
 * open for the next call; the provider's Idempotency-Key, derived from the
 * account and stable across calls, keeps the recipients already mailed from a
 * second copy, and a 409 (same key, a payload that moved, e.g. a renamed user)
 * means that one was mailed too.
 */
export async function deliver(
  deps: FunnelDeps,
  row: { accountId: string; organizationId: string; kind: FunnelKind },
  template: MailTemplate,
  variables: Compose,
): Promise<FunnelMailResult> {
  const now = deps.now?.() ?? Date.now();
  await deps.db
    .prepare(
      `INSERT INTO "funnelMail" ("accountId", "kind", "organizationId", "dueAt") VALUES (?, ?, ?, ?)
       ON CONFLICT ("accountId", "kind") DO NOTHING`,
    )
    .bind(row.accountId, row.kind, row.organizationId, now)
    .run();
  const ledger = await deps.db
    .prepare(`SELECT "settledAt" FROM "funnelMail" WHERE "accountId" = ? AND "kind" = ?`)
    .bind(row.accountId, row.kind)
    .first<{ settledAt: number | null }>();
  if (ledger?.settledAt != null) return { status: "duplicate" };

  const recipients = await funnelRecipients(deps.db, row.organizationId);
  for (const to of recipients) {
    try {
      await deps.mail.sendTemplate({
        template,
        locale: to.locale,
        to: to.email,
        variables: { name: to.name, ...variables(to.locale, to.timeZone) },
        // A recurring kind (`<name>:<which>`) keys on its row too, or the provider would dedupe next week's alert into this one.
        idempotencyKey: await deriveIdempotencyKey(template, to.email, row.kind.includes(":") ? `${row.accountId}:${row.kind}` : row.accountId),
      });
    } catch (err) {
      if (!(err instanceof MailProviderError && err.kind === "idempotency_conflict")) throw err;
    }
  }
  await settle(deps.db, row.accountId, row.kind, now);
  return recipients.length ? { status: "sent", recipients: recipients.length } : { status: "skipped", reason: "no_recipients" };
}

export async function settle(db: D1Database, accountId: string, kind: FunnelKind, at: number): Promise<void> {
  await db
    .prepare(`UPDATE "funnelMail" SET "settledAt" = ? WHERE "accountId" = ? AND "kind" = ?`)
    .bind(at, accountId, kind)
    .run();
}
