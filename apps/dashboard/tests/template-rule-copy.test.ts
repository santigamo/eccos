import { describe, expect, test } from "bun:test";
import {
  analyzeDraftBody,
  analyzeDraftButtons,
  analyzeDraftFooter,
  analyzeTemplate,
  draftWarnings,
  type TemplateRule,
} from "@eccos/core/template-rules";
import { LOCALES } from "../src/i18n/locales";
import { draftWarningMessages, ruleMessage, unsupportedReason } from "../src/lib/template-rule-copy";
import { templates } from "../src/messages/templates";

/**
 * The core template rules keep one English sentence per refusal, which the gateway and the MCP
 * server speak and `template-rules-agreement.test.ts` holds the console to. The console words
 * each refusal by its rule in the viewer's language. This pins the two together: in English the
 * console's words are exactly the core's sentence, and every rule has words in every language.
 */

const long = (n: number) => "x".repeat(n);
const url = (n: number) => `https://e.cc/${long(n - "https://e.cc/".length)}`;
const button = (over: Partial<{ text: string; url: string; exampleUrl: string }>) => ({
  text: "Go",
  url: "https://e.cc/a",
  exampleUrl: "",
  ...over,
});
const row = (components: unknown[], over: Record<string, unknown> = {}) => ({ category: "UTILITY", components, ...over });

/** One refusal per rule code, as the core produces it. A new code without an entry fails the type. */
const REFUSALS: Record<TemplateRule["code"], () => { reason: string; rule: TemplateRule }> = {
  authentication: () => unsupported(analyzeTemplate(row([], { category: "AUTHENTICATION" }))),
  carousel: () => unsupported(analyzeTemplate(row([{ type: "CAROUSEL" }]))),
  "limited-time-offer": () => unsupported(analyzeTemplate(row([{ type: "LIMITED_TIME_OFFER" }]))),
  "header-kind": () => unsupported(analyzeTemplate(row([{ type: "HEADER", format: "LOCATION" }]))),
  "header-parameter": () => unsupported(analyzeTemplate(row([{ type: "HEADER", format: "TEXT", text: "Hi {{1}}" }]))),
  "button-kind": () => unsupported(analyzeTemplate(row([{ type: "BUTTONS", buttons: [{ type: "COPY_CODE" }] }]))),
  "variables-unlined": () => unsupported(analyzeTemplate(row([{ type: "BODY", text: "Hi {{first name}}" }]))),
  "variables-gap": () => unsupported(analyzeTemplate(row([{ type: "BODY", text: "Hi {{1}} {{3}}" }]))),
  "body-empty": () => refused(analyzeDraftBody("")),
  "body-length": () => refused(analyzeDraftBody(long(1025))),
  "body-named": () => refused(analyzeDraftBody("Hi {{name}}")),
  "body-zero": () => refused(analyzeDraftBody("Hi {{0}}")),
  "body-too-many": () => refused(analyzeDraftBody(`${Array.from({ length: 31 }, (_, i) => `{{${i + 1}}}`).join(" ")} end`)),
  "body-gap": () => refused(analyzeDraftBody("Hi {{1}} and {{3}}")),
  "footer-length": () => refused(analyzeDraftFooter(long(61))),
  "footer-variable": () => refused(analyzeDraftFooter("Hi {{1}}")),
  "footer-multiline": () => refused(analyzeDraftFooter("a\nb")),
  "buttons-too-many": () => refused(analyzeDraftButtons(Array.from({ length: 4 }, () => button({})), "Hi")),
  "button-label-missing": () => refused(analyzeDraftButtons([button({ text: " " })], "Hi")),
  "button-label-length": () => refused(analyzeDraftButtons([button({ text: long(26) })], "Hi")),
  "button-label-multiline": () => refused(analyzeDraftButtons([button({ text: "a\nb" })], "Hi")),
  "button-url-missing": () => refused(analyzeDraftButtons([button({ url: "" })], "Hi")),
  "button-url-scheme": () => refused(analyzeDraftButtons([button({ url: "ftp://e.cc" })], "Hi")),
  "button-url-length": () => refused(analyzeDraftButtons([button({ url: url(2001) })], "Hi")),
  "button-url-unclosed": () => refused(analyzeDraftButtons([button({ url: "https://e.cc/{{" })], "Hi")),
  "button-url-variable-name": () =>
    refused(analyzeDraftButtons([button({ url: "https://e.cc/{{my code}}", exampleUrl: "https://e.cc/a" })], "Hi")),
  "button-url-variable-mismatch": () =>
    refused(analyzeDraftButtons([button({ url: "https://e.cc/{{code}}", exampleUrl: "https://e.cc/a" })], "Hi {{1}}")),
  "button-example-missing": () => refused(analyzeDraftButtons([button({ url: "https://e.cc/{{1}}" })], "Hi")),
};

function refused(result: { ok: boolean; reason?: string; rule?: TemplateRule }): { reason: string; rule: TemplateRule } {
  if (result.ok || !result.reason || !result.rule) throw new Error("expected a refusal");
  return { reason: result.reason, rule: result.rule };
}

function unsupported(result: { kind: string; reason?: string; rule?: TemplateRule }): { reason: string; rule: TemplateRule } {
  if (result.kind !== "unsupported" || !result.reason || !result.rule) throw new Error("expected an unsupported template");
  return { reason: result.reason, rule: result.rule };
}

describe("every core rule has the console's words", () => {
  test.each(Object.keys(REFUSALS) as TemplateRule["code"][])("%s: the rule is the one the core names", (code) => {
    expect(REFUSALS[code]().rule.code).toBe(code);
  });

  test.each(Object.keys(REFUSALS) as TemplateRule["code"][])("%s: in English the console says what the core says", (code) => {
    const { reason, rule } = REFUSALS[code]();
    expect(ruleMessage(rule, templates.en.rules)).toBe(reason);
  });

  test.each(Object.keys(REFUSALS) as TemplateRule["code"][])("%s: every language has its own words", (code) => {
    const { rule } = REFUSALS[code]();
    const english = ruleMessage(rule, templates.en.rules);
    for (const locale of LOCALES.filter((l) => l !== "en")) {
      const words = ruleMessage(rule, templates[locale].rules);
      expect(words.trim()).not.toBe("");
      expect(words).not.toBe(english);
    }
  });

  test("a template the console cannot send says why through the same words", () => {
    const sendability = analyzeTemplate(row([{ type: "HEADER", format: "LOCATION" }]));
    if (sendability.kind !== "unsupported") throw new Error("expected unsupported");
    expect(unsupportedReason(sendability)).toBe(sendability.reason);
    expect(unsupportedReason(sendability, templates.es.rules)).toContain("ubicación");
  });

  test("the review warnings are the core's, in each language", () => {
    const body = "{{1}} {{2}}";
    expect(draftWarningMessages(body)).toEqual(draftWarnings(body));
    expect(draftWarningMessages(body, templates.it.rules)[0]).toContain("variabile");
  });
});
