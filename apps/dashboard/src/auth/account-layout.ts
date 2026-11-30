/**
 * The look of the five account emails (verification, reset, invitation and the two for
 * two-factor authentication), as registered with the provider. The English output is
 * byte-for-byte what is live there (tests/mail-locale.test.ts pins its hash), so a sync
 * reports "unchanged"; the other languages reuse the layout with their own words from
 * `src/messages/mail`.
 */
import type { Locale } from "../i18n/locales";
import type { AccountCommon, AccountTemplateCopy } from "../messages/mail/en";
import type { RenderedTemplate } from "./mail-layout";

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const CELL = `font-family:${FONT};`;

const heading = (text: string, lineHeight: string) =>
  `<tr><td style="padding:22px 32px 0;${CELL}font-size:23px;line-height:${lineHeight};color:#0b141a;">${text}</td></tr>`;

const body = (html: string) => `<tr><td style="padding:18px 32px 0;${CELL}font-size:15px;line-height:1.6;color:#3d4744;">
${html}
</td></tr>`;

const button = (label: string, urlVar: string) => `<tr><td style="padding:26px 32px 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="#25d366" style="background-color:#25d366;padding:14px 28px;">
<a href="{{${urlVar}}}" style="${CELL}font-size:15px;font-weight:600;color:#06120c;text-decoration:none;display:inline-block;">${label}</a>
</td>
</tr></table>
</td></tr>`;

const small = (top: number, html: string) => `<tr><td style="padding:${top}px 32px 0;${CELL}font-size:13px;line-height:1.6;color:#56635f;">
${html}
</td></tr>`;

const pasteLink = (common: AccountCommon, urlVar: string) =>
  `${common.pasteLink}<br>\n<a href="{{${urlVar}}}" style="color:#0b141a;text-decoration:underline;word-break:break-all;">{{${urlVar}}}</a>`;

const codeBox = `<tr><td style="padding:26px 32px 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background-color:#f5f5f4;border:1px solid #e2e2dd;padding:14px 22px;${CELL}font-size:26px;font-weight:700;letter-spacing:0.18em;color:#0b141a;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;">{{code}}</td></tr></table></td></tr>`;

const invitedBy = (label: string) => `<tr><td style="padding:24px 32px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f7f7f5;border:1px solid #e2e2dd;"><tr>
<td style="padding:16px 18px;${CELL}">
<div style="font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#6b7772;">${label}</div>
<div style="padding-top:8px;font-size:15px;color:#0b141a;">{{inviter_name}}</div>
<div style="padding-top:3px;font-size:13px;color:#56635f;word-break:break-all;">{{inviter_email}}</div>
</td>
</tr></table>
</td></tr>`;

const rule = `<tr><td style="padding:28px 32px 0;font-size:0;line-height:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="#e2e2dd" style="background-color:#e2e2dd;font-size:0;line-height:0;height:1px;">&nbsp;</td></tr></table></td></tr>`;

const footer = (notice: string, tagline: string) => `<tr><td style="padding:18px 32px 30px;${CELL}font-size:12px;line-height:1.6;color:#6b7772;">
${notice}<br><br>
${tagline}
</td></tr>`;

export type AccountKind = "verify-email" | "reset-password" | "invite-member" | "two-factor-code" | "two-factor-changed";

export function renderAccountTemplate(kind: AccountKind, copy: AccountTemplateCopy, common: AccountCommon, locale: Locale): RenderedTemplate {
  const urlVar = kind === "invite-member" ? "accept_url" : "url";
  const intro = kind === "invite-member" ? copy.intro : `${common.greeting}<br><br>\n${copy.intro}`;
  const rows: string[] = [heading(copy.heading, kind === "invite-member" ? "1.3" : "1.25"), body(intro)];
  if (kind === "invite-member") rows.push(invitedBy(common.invitedBy));
  if (copy.button) rows.push(button(copy.button, urlVar));
  if (kind === "two-factor-code") rows.push(codeBox);
  if (kind === "invite-member") rows.push(small(20, `${copy.extra}<br><br>\n${pasteLink(common, urlVar)}`));
  else if (copy.button) rows.push(small(24, pasteLink(common, urlVar)));
  // The live templates carry an empty slot where the others have a button or a code.
  rows.push(kind === "two-factor-changed" ? `\n${rule}` : rule, footer(copy.notice, common.tagline));

  const body_html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${copy.title}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f4;-webkit-text-size-adjust:100%;">
<div style="display:none;font-size:1px;color:#f5f5f4;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${copy.preheader}</div>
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

<tr><td style="padding:30px 32px 0;${CELL}font-size:13px;font-weight:700;letter-spacing:0.22em;color:#0b141a;">ECCOS</td></tr>

${rows.join("\n\n")}

</table>
</td></tr></table>
</body>
</html>
${kind.startsWith("two-factor") ? "\n" : ""}`;
  return { subject: copy.subject, body_text: copy.text, body_html };
}
