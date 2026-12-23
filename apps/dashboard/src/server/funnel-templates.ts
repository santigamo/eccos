/**
 * The funnel templates, as synced to the provider (docs/auth-email-delivery.md,
 * "Funnel emails"), one per language. Copy from Paper "4 · Emails", translated in
 * `src/messages/mail`. The recovery, day-2 nudge and cancellation emails are plain personal notes; the others use
 * the console's transactional shell.
 */
import { providerTemplateId, type MailTemplate } from "../auth/mail";
import { renderTemplate, type RenderedTemplate } from "../auth/mail-layout";
import { LOCALES, type Locale } from "../i18n/locales";
import { mail } from "../messages/mail";

export type FunnelTemplateName = Extract<MailTemplate, `funnel-${string}`>;

export interface ProviderTemplate extends RenderedTemplate {
  /** The name registered with the provider: the template's own for English, suffixed with the language otherwise. */
  id: string;
  template: FunnelTemplateName;
  locale: Locale;
}

/** How each email ends: the plain notes, the day-12 warning and the alert are signed with a name, the others with its title. */
const SIGNOFF = {
  "funnel-recovery": { style: "plain", signoff: "santi" },
  "funnel-activated": { style: "shell", signoff: "founder" },
  "funnel-window-ending": { style: "shell", signoff: "founder" },
  "funnel-paused": { style: "shell", signoff: "founder" },
  "funnel-never-activated": { style: "shell", signoff: "santi" },
  "funnel-activation-nudge": { style: "plain", signoff: "santi" },
  "funnel-alert": { style: "shell", signoff: "santi" },
  "funnel-cancelled": { style: "plain", signoff: "santi" },
} as const satisfies Record<FunnelTemplateName, { style: "plain" | "shell"; signoff: "santi" | "founder" }>;

export const FUNNEL_TEMPLATES: ProviderTemplate[] = LOCALES.flatMap((locale) =>
  (Object.keys(SIGNOFF) as FunnelTemplateName[]).map((template) => ({
    id: providerTemplateId(template, locale),
    template,
    locale,
    ...renderTemplate(mail[locale].templates[template], { locale, founder: mail[locale].founder, ...SIGNOFF[template] }),
  })),
);
