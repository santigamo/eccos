/**
 * The look of the provider templates: the console's transactional shell and the
 * founder's plain note. Copy comes from `src/messages/mail` (one set per language);
 * this file only lays it out, so every language gets the same email.
 */
import type { Locale } from "../i18n/locales";
import type { Block, TemplateCopy } from "../messages/mail/en";
import type { MailTemplate } from "./mail";

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const P = `font-family:${FONT};font-size:15px;line-height:1.6;color:#3d4744;`;

const strong = (value: string) => `<strong style="color:#0b141a;font-weight:600;">${value}</strong>`;

/** `**bold**` and `[label]({{url}})` in a copy string, as HTML. */
function inline(markup: string): string {
  return markup
    .replace(/\*\*(.+?)\*\*/g, (_, bold: string) => strong(bold))
    .replace(/\[(.+?)\]\((.+?)\)/g, (_, label: string, href: string) => `<a href="${href}" style="color:#0b141a;text-decoration:underline;">${label}</a>`);
}

/** The same markup, as plain text. */
const plainText = (markup: string): string => markup.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[(.+?)\]\(.+?\)/g, "$1");

const paragraph = (html: string, top: number) => `<tr><td style="padding:${top}px 32px 0;${P}">${html}</td></tr>`;

const button = (label: string, urlVar: string) => `<tr><td style="padding:24px 32px 8px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="#25d366" style="background-color:#25d366;padding:14px 28px;">
<a href="{{${urlVar}}}" style="font-family:${FONT};font-size:15px;font-weight:600;color:#06120c;text-decoration:none;display:inline-block;">${label}</a>
</td></tr></table>
</td></tr>`;

const list = (title: string, items: string[]) =>
  `<tr><td style="padding:16px 32px 0;font-family:${FONT};">
<div style="font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#6b7772;padding-bottom:4px;">${title}</div>
${items.map((item) => `<div style="${P}">&middot;&nbsp; ${item}</div>`).join("\n")}
</td></tr>`;

/** How a template ends: nothing (a system mail), Santi's name, or his name and title. */
export type Signoff = "none" | "santi" | "founder";

export interface Layout {
  locale: Locale;
  /** `shell` is the branded transactional mail; `plain` is a personal note with no brand or button. */
  style: "shell" | "plain";
  signoff: Signoff;
  /** The word under Santi's name for `founder`, in the language. */
  founder: string;
  /** The placeholder the button's link comes from. */
  urlVar?: string;
}

export interface RenderedTemplate {
  subject: string;
  body_text: string;
  body_html: string;
}

/** One template in one language, as registered with the provider. */
export interface RegisteredTemplate<Name extends MailTemplate> extends RenderedTemplate {
  /** The name registered with the provider: the template's own for English, suffixed with the language otherwise. */
  id: string;
  template: Name;
  locale: Locale;
}

function textOf(block: Block, urlVar: string): string {
  if ("p" in block) return block.text ?? plainText(block.p);
  if ("list" in block) return `${block.list}\n${block.items.map((item) => `- ${item}`).join("\n")}`;
  return `${block.button}: {{${urlVar}}}`;
}

function shellRow(block: Block, index: number, urlVar: string): string {
  if ("p" in block) return paragraph(inline(block.p), index === 0 ? 22 : 16);
  if ("list" in block) return list(block.list, block.items);
  return button(block.button, urlVar);
}

export function renderTemplate(copy: TemplateCopy, layout: Layout): RenderedTemplate {
  const urlVar = layout.urlVar ?? "url";
  const ending = layout.signoff === "none" ? "" : layout.signoff === "santi" ? "\n\nSanti" : `\n\nSanti\n${layout.founder}`;
  const body_text = `${copy.blocks.map((block) => textOf(block, urlVar)).join("\n\n")}${ending}\n`;
  const body_html =
    layout.style === "plain"
      ? plain(copy, layout)
      : shell(
          copy,
          layout,
          copy.blocks.map((block, index) => shellRow(block, index, urlVar)),
        );
  return { subject: copy.subject, body_text, body_html };
}

function shell(copy: TemplateCopy, layout: Layout, rows: string[]): string {
  const signoff =
    layout.signoff === "none"
      ? `<tr><td style="padding:0 0 30px;font-size:0;line-height:0;">&nbsp;</td></tr>`
      : `<tr><td style="padding:24px 32px 30px;font-family:${FONT};font-size:15px;line-height:1.5;color:#0b141a;">Santi${
          layout.signoff === "founder" ? `<br><span style="font-size:13px;color:#6b7772;">${layout.founder}</span>` : ""
        }</td></tr>`;
  return `<!doctype html>
<html lang="${layout.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${copy.subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f4;-webkit-text-size-adjust:100%;">
<div style="display:none;font-size:1px;color:#f5f5f4;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${copy.preheader ?? ""}</div>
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
${rows.join("\n")}
${signoff}
</table>
</td></tr></table>
</body>
</html>
`;
}

function plain(copy: TemplateCopy, layout: Layout): string {
  const paragraphs = copy.blocks.map((block) => ("p" in block ? inline(block.p) : ""));
  return `<!doctype html>
<html lang="${layout.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${copy.subject}</title>
</head>
<body style="margin:0;padding:24px 16px;background-color:#ffffff;">
<div style="max-width:560px;${P}color:#1f2725;">
${paragraphs.map((html) => `<p style="margin:0 0 16px;">${html}</p>`).join("\n")}
<p style="margin:0;">Santi</p>
</div>
</body>
</html>`;
}
