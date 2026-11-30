/**
 * The account emails, as registered with the provider, one per language: sign-up
 * verification, password reset, an invitation, and the two for two-factor
 * authentication. Their words are in `src/messages/mail`; the layout is
 * ./account-layout.ts. The English ones are byte-for-byte what is live, and carry the
 * bare template names.
 */
import { renderAccountTemplate } from "./account-layout";
import { providerTemplateId, type MailTemplate } from "./mail";
import type { RenderedTemplate } from "./mail-layout";
import { LOCALES, type Locale } from "../i18n/locales";
import { mail } from "../messages/mail";
import type { AccountTemplateKey } from "../messages/mail/en";

export type AuthTemplateName = Extract<MailTemplate, AccountTemplateKey>;

export interface AuthProviderTemplate extends RenderedTemplate {
  id: string;
  template: AuthTemplateName;
  locale: Locale;
}

const NAMES: AuthTemplateName[] = ["verify-email", "reset-password", "invite-member", "two-factor-code", "two-factor-changed"];

export const AUTH_TEMPLATES: AuthProviderTemplate[] = LOCALES.flatMap((locale) =>
  NAMES.map((template) => ({
    id: providerTemplateId(template, locale),
    template,
    locale,
    ...renderAccountTemplate(template, mail[locale].accountTemplates[template], mail[locale].account, locale),
  })),
);
