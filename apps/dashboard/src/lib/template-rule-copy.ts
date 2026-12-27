import {
  draftWarningCodes,
  type TemplateHeaderMediaFormat,
  type TemplateRule,
  type TemplateSendability,
} from "@eccos/core/template-rules";
import { en } from "../messages/templates/en";

type RuleCopy = typeof en.rules;

/** `HEADER_SAMPLES`' types, as people name them. */
export const HEADER_FILE_TYPES: Record<TemplateHeaderMediaFormat, string> = { image: "JPG, PNG", video: "MP4", document: "PDF" };

/**
 * A refusal from `@eccos/core`'s template rules in the console's words. The gateway keeps the
 * English `reason` those rules carry; the console words the `rule` behind it, so a Spanish operator
 * reads Spanish while the gateway and its tests keep one English sentence per rule.
 */
export function ruleMessage(rule: TemplateRule, m: RuleCopy = en.rules): string {
  switch (rule.code) {
    case "authentication":
      return `${m.authentication} ${m.sendThroughApi}`;
    case "carousel":
      return `${m.carousel} ${m.sendThroughApi}`;
    case "limited-time-offer":
      return `${m.limitedTimeOffer} ${m.sendThroughApi}`;
    case "header-kind":
      return `${m.headerKind(m.kinds[rule.kind] ?? rule.kind)} ${m.sendThroughApi}`;
    case "header-parameter":
      return `${m.headerParameter} ${m.sendThroughApi}`;
    case "button-kind":
      return `${m.buttonKind(m.kinds[rule.kind] ?? rule.kind)} ${m.sendThroughApi}`;
    case "variables-unlined":
      return `${m.variablesUnlined} ${m.sendThroughApi}`;
    case "variables-gap":
      return `${m.variablesGap} ${m.sendThroughApi}`;
    case "body-empty":
      return m.bodyEmpty;
    case "body-length":
      return m.bodyLength(rule.length, rule.max);
    case "body-named":
      return m.bodyNamed;
    case "body-zero":
      return m.bodyZero;
    case "body-too-many":
      return m.bodyTooMany(rule.max);
    case "body-gap":
      return m.bodyGap(rule.max, rule.missing);
    case "footer-length":
      return m.footerLength(rule.max);
    case "footer-variable":
      return m.footerVariable;
    case "footer-multiline":
      return m.footerMultiline;
    case "buttons-too-many":
      return m.buttonsTooMany(rule.max);
    case "button-label-missing":
      return m.buttonLabelMissing(rule.n);
    case "button-label-length":
      return m.buttonLabelLength(rule.n, rule.max);
    case "button-label-multiline":
      return m.buttonLabelMultiline(rule.n);
    case "button-url-missing":
      return m.buttonUrlMissing(rule.n);
    case "button-url-scheme":
      return m.buttonUrlScheme(rule.n);
    case "button-url-length":
      return m.buttonUrlLength(rule.n, rule.max);
    case "button-url-unclosed":
      return m.buttonUrlUnclosed(rule.n);
    case "button-url-variable-name":
      return m.buttonUrlVariableName(rule.n);
    case "button-url-variable-mismatch":
      return m.buttonUrlVariableMismatch(rule.n);
    case "button-example-missing":
      return m.buttonExampleMissing(rule.n);
    case "header-file-missing":
      return m.headerFileMissing;
    case "header-file-type":
      return m.headerFileType(HEADER_FILE_TYPES[rule.kind]);
    case "header-file-size":
      return m.headerFileSize(rule.maxMb);
  }
}

/** Why a template cannot be sent from the console, in the console's words. */
export function unsupportedReason(
  sendability: Extract<TemplateSendability, { kind: "unsupported" }>,
  m: RuleCopy = en.rules,
): string {
  return ruleMessage(sendability.rule, m);
}

/** The review risks of a draft body, in the console's words. */
export function draftWarningMessages(text: string, m: RuleCopy = en.rules): string[] {
  return draftWarningCodes(text).map((code) => m.warnings[code]);
}
