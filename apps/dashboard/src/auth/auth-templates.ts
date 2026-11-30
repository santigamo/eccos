/**
 * The account emails, as registered with the provider, one per language: sign-up
 * verification, password reset, an invitation, and the two for two-factor
 * authentication. Their words are in `src/messages/mail`; the layout is the one the
 * funnel emails use (./mail-layout.ts). The English names are the bare template names.
 */
import { providerTemplateId, type MailTemplate } from "./mail";
import { renderTemplate, type RenderedTemplate } from "./mail-layout";
import { LOCALES, type Locale } from "../i18n/locales";
import { mail } from "../messages/mail";

export type AuthTemplateName = Extract<MailTemplate, "verify-email" | "reset-password" | "invite-member" | "two-factor-code" | "two-factor-changed">;

export interface AuthProviderTemplate extends RenderedTemplate {
  id: string;
  template: AuthTemplateName;
  locale: Locale;
}

/** The placeholder each template's button takes its link from. */
const BUTTON_LINK: Record<AuthTemplateName, string> = {
  "verify-email": "url",
  "reset-password": "url",
  "invite-member": "accept_url",
  "two-factor-code": "url",
  "two-factor-changed": "url",
};

export const AUTH_TEMPLATES: AuthProviderTemplate[] = LOCALES.flatMap((locale) =>
  (Object.keys(BUTTON_LINK) as AuthTemplateName[]).map((template) => ({
    id: providerTemplateId(template, locale),
    template,
    locale,
    ...renderTemplate(mail[locale].templates[template], {
      locale,
      style: "shell",
      signoff: "none",
      founder: mail[locale].founder,
      urlVar: BUTTON_LINK[template],
    }),
  })),
);
