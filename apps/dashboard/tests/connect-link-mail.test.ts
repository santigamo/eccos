import { afterEach, describe, expect, test } from "bun:test";
import type { MailSender, MailTemplateMessage } from "../src/auth/mail";
import { providerTemplateId, TEMPLATE_VARIABLES } from "../src/auth/mail";
import { ReccadoMailSender } from "../src/auth/mail-reccado";
import { LOCALES } from "../src/i18n/locales";
import { connectLink } from "../src/messages/connect-link";
import { mailLinkOutcome } from "../src/server/connect-link-mail";
import { CONNECT_LINK_TEMPLATES } from "../src/server/connect-link-templates";

function recorder() {
  const sent: MailTemplateMessage[] = [];
  const sender: MailSender = {
    async sendTemplate(msg) {
      sent.push(msg);
      return { status: "sent" };
    },
  };
  return { sent, sender };
}

const base = { to: "ruben@example.com", workspace: "NACEX 2801", url: "https://console.example/numbers", unique: "link_1:connected" };

describe("the outcome mail", () => {
  test.each(LOCALES)("%s carries the language and its own sentences", async (locale) => {
    const { sent, sender } = recorder();
    await mailLinkOutcome(sender, { ...base, outcome: "connected", locale });
    await mailLinkOutcome(sender, { ...base, outcome: "owned", locale, unique: "link_1:owned" });
    const words = connectLink[locale].mail;
    expect(sent.map((m) => [m.template, m.locale])).toEqual([
      ["connect-link-connected", locale],
      ["connect-link-failed", locale],
    ]);
    expect(sent[0]?.variables).toEqual({ workspace: base.workspace, url: base.url, note: words.notes.connected });
    expect(sent[1]?.variables).toEqual({ workspace: base.workspace, url: base.url, reason: words.reasons.owned });
    if (locale !== "en") expect(words.notes.connected).not.toBe(connectLink.en.mail.notes.connected);
  });

  test("English when no language is known", async () => {
    const { sent, sender } = recorder();
    await mailLinkOutcome(sender, { ...base, outcome: "connected_partly" });
    expect(sent[0]?.locale).toBe("en");
    expect(sent[0]?.variables.note).toBe(connectLink.en.mail.notes.connected_partly);
  });
});

describe("the provider templates", () => {
  test("one pair per language, English under the bare name, with the declared placeholders", () => {
    expect(CONNECT_LINK_TEMPLATES.map((t) => t.id).sort()).toEqual(
      [
        "connect-link-connected",
        "connect-link-connected-es",
        "connect-link-connected-it",
        "connect-link-connected-pt",
        "connect-link-failed",
        "connect-link-failed-es",
        "connect-link-failed-it",
        "connect-link-failed-pt",
      ].sort(),
    );
    for (const t of CONNECT_LINK_TEMPLATES) {
      const declared = TEMPLATE_VARIABLES[t.template];
      for (const text of [t.subject, t.body_text, t.body_html]) {
        const used = new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
        for (const name of used) expect(declared).toContain(name);
      }
      for (const name of declared) {
        expect(t.body_text).toContain(`{{${name}}}`);
        expect(t.body_html).toContain(`{{${name}}}`);
      }
      expect(t.body_html).toContain(`<html lang="${t.locale}">`);
      expect(t.subject).toContain("{{workspace}}");
    }
  });
});

describe("the adapter", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });
  const sender = new ReccadoMailSender({ RECCADO_API_KEY: "k", RECCADO_ENDPOINT: "https://r.example.workers.dev/v1/mailboxes/mbx_1/transactional/messages" });
  const message: MailTemplateMessage = {
    template: "connect-link-connected",
    locale: "it",
    to: "a@b.co",
    variables: { workspace: "W", note: "n", url: "u" },
    idempotencyKey: "key",
  };

  test("sends the suffixed template when it is registered", async () => {
    const used: string[] = [];
    globalThis.fetch = (async (_: unknown, init?: RequestInit) => {
      used.push(JSON.parse(String(init?.body)).template);
      return Response.json({ status: "sent" }, { status: 200 });
    }) as typeof fetch;
    await sender.sendTemplate(message);
    expect(used).toEqual([providerTemplateId("connect-link-connected", "it")]);
    expect(used).toEqual(["connect-link-connected-it"]);
  });

  test.each(["template_not_found", "template_not_allowed"])("falls back to the English template on %s for the language", async (error) => {
    const used: string[] = [];
    globalThis.fetch = (async (_: unknown, init?: RequestInit) => {
      const template = JSON.parse(String(init?.body)).template;
      used.push(template);
      return template.endsWith("-it")
        ? Response.json({ status: "rejected", requestId: "", keyId: "k", error }, { status: 403 })
        : Response.json({ status: "sent" }, { status: 200 });
    }) as typeof fetch;
    expect(await sender.sendTemplate(message)).toEqual({ status: "sent" });
    expect(used).toEqual(["connect-link-connected-it", "connect-link-connected"]);
  });

  test("a missing English template throws once, with no second attempt", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return Response.json({ status: "rejected", requestId: "", keyId: "k", error: "template_not_found" }, { status: 403 });
    }) as typeof fetch;
    await expect(sender.sendTemplate({ ...message, locale: "en" })).rejects.toThrow();
    expect(calls).toBe(1);
  });

  test("another refusal in a language is not hidden by the fallback", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return Response.json({ status: "rejected", requestId: "", keyId: "k", error: "invalid_api_key" }, { status: 403 });
    }) as typeof fetch;
    await expect(sender.sendTemplate(message)).rejects.toThrow();
    expect(calls).toBe(1);
  });
});
