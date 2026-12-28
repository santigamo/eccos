import { providerTemplateId, type MailTemplate } from "../auth/mail";
import type { RegisteredTemplate } from "../auth/mail-layout";
import { LOCALES, type Locale } from "../i18n/locales";
import { connectLink } from "../messages/connect-link";

/**
 * The two connection-link emails as registered with the provider, one per language
 * (`connect-link-connected`, `connect-link-connected-es`, ...). English is the template
 * already live; the words of every language are `messages/connect-link/*.ts` (`mail`).
 */
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const cell = (top: number, size: number, color: string, extra = "") =>
  `padding:${top}px 32px 0;font-family:${FONT};font-size:${size}px;line-height:1.6;color:${color};${extra}`;

const html = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/·/g, "&middot;");
const plain = (text: string) => text.replace(/ · /g, " - ");

type KindOf<Name> = Name extends `connect-link-${infer K}` ? K : never;
type Kind = KindOf<MailTemplate>;
/** The placeholder holding the sentence the console writes: what to do, or why it failed. */
const SENTENCE: Record<Kind, string> = { connected: "note", failed: "reason" };

export type ConnectLinkTemplate = RegisteredTemplate<Extract<MailTemplate, `connect-link-${string}`>>;

function render(locale: Locale, kind: Kind): ConnectLinkTemplate {
  const { mail } = connectLink[locale];
  const copy = mail[kind];
  const [before, after] = copy.lead;
  const sentence = `{{${SENTENCE[kind]}}}`;
  const body_text = `ECCOS\n\n${before}{{workspace}}${after}\n\n${sentence}\n\n${mail.open}: {{url}}\n\n${mail.why}\n\n${plain(mail.tagline)}\n`;
  const body_html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${html(copy.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f4;-webkit-text-size-adjust:100%;">
<div style="display:none;font-size:1px;color:#f5f5f4;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${html(copy.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f5f4;">
<tr><td align="center" style="padding:32px 16px;">

<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e2e2dd;">

<tr><td style="padding:0;font-size:0;line-height:0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="34%" height="4" bgcolor="#25d366" style="background-color:#25d366;font-size:0;line-height:0;height:4px;">&nbsp;</td>
<td width="33%" height="4" bgcolor="#34e27a" style="background-color:#34e27a;font-size:0;line-height:0;height:4px;">&nbsp;</td>
<td width="33%" height="4" bgcolor="#0fb39a" style="background-color:#0fb39a;font-size:0;line-height:0;height:4px;">&nbsp;</td>
</tr></table>
</td></tr>

<tr><td style="padding:30px 32px 0;font-family:${FONT};font-size:13px;font-weight:700;letter-spacing:0.22em;color:#0b141a;">ECCOS</td></tr>

<tr><td style="padding:22px 32px 0;font-family:${FONT};font-size:23px;line-height:1.25;color:#0b141a;">${html(copy.heading)}</td></tr>

<tr><td style="${cell(18, 15, "#3d4744")}">
${html(before)}<strong>{{workspace}}</strong>${html(after)}<br><br>${sentence}
</td></tr>

<tr><td style="padding:26px 32px 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="#25d366" style="background-color:#25d366;padding:14px 28px;">
<a href="{{url}}" style="font-family:${FONT};font-size:15px;font-weight:600;color:#06120c;text-decoration:none;display:inline-block;">${html(mail.open)}</a>
</td>
</tr></table>
</td></tr>

<tr><td style="${cell(24, 13, "#56635f")}">
${html(mail.paste)}<br>
<a href="{{url}}" style="color:#0b141a;text-decoration:underline;word-break:break-all;">{{url}}</a>
</td></tr>

<tr><td style="padding:28px 32px 0;font-size:0;line-height:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="#e2e2dd" style="background-color:#e2e2dd;font-size:0;line-height:0;height:1px;">&nbsp;</td></tr></table></td></tr>

<tr><td style="padding:18px 32px 30px;font-family:${FONT};font-size:12px;line-height:1.6;color:#6b7772;">
${html(mail.why)}<br><br>
${html(mail.tagline)}
</td></tr>

</table>
</td></tr></table>
</body>
</html>

`;
  const template = `connect-link-${kind}` as const;
  return { id: providerTemplateId(template, locale), template, locale, subject: copy.subject, body_text, body_html };
}

export const CONNECT_LINK_TEMPLATES: ConnectLinkTemplate[] = LOCALES.flatMap((locale) => [
  render(locale, "connected"),
  render(locale, "failed"),
]);
