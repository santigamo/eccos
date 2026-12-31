/**
 * The console's emails in the recipient's language: what each template says in each
 * language, which language a send picks (the request's, else the one stored on the
 * user, else English), and that the stored one follows sign-up, sign-in and the switchers.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Database } from "bun:sqlite";
import { enrollTotp } from "./helpers/step-up";
import { getMigrations } from "better-auth/db/migration";
import { AUTH_TEMPLATES } from "../src/auth/auth-templates";
import { createAuth } from "../src/auth/auth";
import { AUTH_LINK_EXPIRY, AUTH_LINK_EXPIRY_SECONDS } from "../src/lib/auth-link-expiry";
import { CaptureMailSender, mailLocale, providerTemplateId, TEMPLATE_VARIABLES } from "../src/auth/mail";
import { ReccadoMailSender } from "../src/auth/mail-reccado";
import { getAuthForRequest } from "../src/auth/request-auth";
import { saveUserLocale } from "../src/auth/user-locale";
import { saveUserTimeZone } from "../src/auth/user-time-zone";
import { detectLocale, LOCALES, type Locale } from "../src/i18n/locales";
import { mail } from "../src/messages/mail";
import type { AccountTemplateKey, MailTemplateKey } from "../src/messages/mail";
import { auth as authScreens } from "../src/messages/auth";
import { FUNNEL_TEMPLATES } from "../src/server/funnel-templates";

const SECRET = "test-secret-32-chars-minimum-length!!";
const BASE_URL = "http://localhost:3000";
const PASSWORD = "correct-horse-battery";

const ALL = [...AUTH_TEMPLATES, ...FUNNEL_TEMPLATES];
const ACCOUNT = new Set<string>(AUTH_TEMPLATES.map((t) => t.template));
const sha256 = (t: { subject: string; body_text: string; body_html: string }) =>
  createHash("sha256").update(JSON.stringify([t.subject, t.body_text, t.body_html])).digest("hex");

/** SHA-256 of what the provider holds, read from the live mailbox: a sync reports "unchanged" while these hold. */
const LIVE_ENGLISH: Record<string, string> = {
  "verify-email": "39b87ce67ca06bc589600c25a888fd3752e7bb4523a237ba4aa9a821274b5cf9",
  "reset-password": "5a275bc90c8a2e0408e3ef126a5a5eba5faa1658e6bb3f1f9c20739ce494f879",
  "invite-member": "90a541064110502e20e374761d6301e96be2113fd68b3d17888797101e8eeaf2",
  "two-factor-code": "ebe539e63ca41456ce162a185e9eba6bca077fa1cd6cc509a9ea4160f1340724",
  "two-factor-changed": "7d3873cc6360cf8094e3fb6c71f92b0b9c3164e6107d040b871db65170bbd2ab",
  "funnel-recovery": "04b2c72d6486f05bb71bc2bc2ad3209c6596485f34c68cf60f0ed8a0ca78c5dd",
  "funnel-activated": "af0fe44e3545c2aad8f00d022fe1f40581cf6d97b2c1a0d55a9c8f5088c50ca2",
  "funnel-window-ending": "3554c41c7195326f70c960527115f06198689ed2981d927d273b1fb800990298",
  "funnel-paused": "554126015318bf62c5d599c473bb45caa6862a6d25e12f83636224fda955f1f9",
  "funnel-never-activated": "1cc50649848acdbf3eb72821fffab7b35787d47bc4d64f55f5007bd51ee96782",
  "funnel-activation-nudge": "082d8f49b787be46b62da22b94cdb770e839e2eccb1a9e3fc28bfd5c0df7b480",
  // New with the not-connected note (eccos-pvoa): the provider holds it once the templates are synced.
  "funnel-not-connected": "4c19b998de340e3d87d1fac0397c092b77791c6319eefea3e594725cf657ac39",
  // New with proactive alerts (eccos-vocc.14): the provider holds it once the deploy syncs the templates.
  "funnel-alert": "86d2eaa69803a8e74a99f2fc7091ed9c36342e6c51c817d1b1997f3d82ac16e6",
  // New with the cancellation note (eccos-lvqk): the provider holds it once the deploy syncs the templates.
  "funnel-cancelled": "4e42a09f653f59b56cc1979bb36ab978dde39fe55601ca0799ee69d355344877",
};

describe("the English templates are the live ones", () => {
  test("each hashes to what the provider holds", () => {
    const english = Object.fromEntries(ALL.filter((t) => t.locale === "en").map((t) => [t.id, sha256(t)]));
    expect(english).toEqual(LIVE_ENGLISH);
  });
});

const placeholders = (text: string) => [...new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].sort();

describe("every template, in every language", () => {
  test("there is one per template and language", () => {
    expect(ALL).toHaveLength(14 * LOCALES.length);
    expect(new Set(ALL.map((t) => t.id)).size).toBe(ALL.length);
  });

  test("every account email in the catalog is registered, in every language", () => {
    const catalog: string[] = Object.keys(mail.en.accountTemplates).sort();
    for (const locale of LOCALES) {
      const registered: string[] = AUTH_TEMPLATES.filter((t) => t.locale === locale).map((t) => t.template);
      expect(registered.sort()).toEqual(catalog);
    }
  });

  test("each uses exactly the variables the console sends", () => {
    for (const t of ALL) {
      const declared = [...TEMPLATE_VARIABLES[t.template]].sort();
      expect(placeholders(t.body_text)).toEqual(declared);
      expect(placeholders(t.body_html)).toEqual(declared);
      for (const name of placeholders(t.subject)) expect(declared).toContain(name);
    }
  });

  test("the subject, the language tag and both parts speak the template's language", () => {
    for (const t of ALL) {
      const account = ACCOUNT.has(t.template) ? mail[t.locale].accountTemplates[t.template as AccountTemplateKey] : undefined;
      const funnel = account ? undefined : mail[t.locale].templates[t.template as MailTemplateKey];
      expect(t.subject).toBe((account ?? funnel)!.subject);
      expect(t.body_html).toContain(`<html lang="${t.locale}">`);
      expect(t.body_html).toContain(`<title>${account?.title ?? t.subject}</title>`);
      const first = funnel?.blocks.find((b) => "p" in b);
      if (first && "p" in first) expect(t.body_text).toContain(first.p.replace(/\*\*|\[|\]\(.*?\)/g, ""));
      if (account) expect(t.body_html).toContain(account.heading);
      if (t.locale !== "en") {
        const english = ALL.find((e) => e.template === t.template && e.locale === "en")!;
        expect(t.subject).not.toBe(english.subject);
        expect(t.body_text).not.toBe(english.body_text);
      }
    }
  });

  test("links and the code survive: the button goes to the link, the plain part carries it", () => {
    const link: Record<string, string> = { "invite-member": "accept_url" };
    for (const t of ALL) {
      const hasButton = ACCOUNT.has(t.template)
        ? Boolean(mail[t.locale].accountTemplates[t.template as AccountTemplateKey].button)
        : mail[t.locale].templates[t.template as MailTemplateKey].blocks.some((b) => "button" in b);
      const variable = link[t.template] ?? "url";
      if (hasButton) {
        expect(t.body_html).toContain(`href="{{${variable}}}"`);
        expect(t.body_text).toContain(ACCOUNT.has(t.template) ? `{{${variable}}}` : `: {{${variable}}}`);
      }
      if (t.template === "two-factor-code") {
        expect(t.body_html).toContain("{{code}}");
        expect(t.body_text).toContain("{{code}}");
      }
    }
    // The recovery and not-connected notes and the day-2 nudge link inline, in both parts.
    for (const t of FUNNEL_TEMPLATES.filter((t) => ["funnel-recovery", "funnel-not-connected", "funnel-activation-nudge"].includes(t.template))) {
      expect(t.body_html).toContain('<a href="{{url}}"');
      expect(t.body_text).toContain("{{url}}");
    }
  });

  test("the verification and reset mails say the same duration the screens do, in the same words", () => {
    expect(AUTH_LINK_EXPIRY_SECONDS).toBe(60 * 60);
    for (const locale of LOCALES) {
      for (const template of ["verify-email", "reset-password"] as const) {
        expect(AUTH_TEMPLATES.find((t) => t.template === template && t.locale === locale)!.body_text).toContain(AUTH_LINK_EXPIRY[locale]);
      }
      const screens = authScreens[locale];
      expect(screens.signUp.sentBody).toContain(AUTH_LINK_EXPIRY[locale]);
      expect(screens.forgot.sentBody).toContain(AUTH_LINK_EXPIRY[locale]);
      expect(screens.reset.expiredBody).toContain(AUTH_LINK_EXPIRY[locale]);
    }
  });

  test("the funnel notes keep Santi's voice in every language: no em dashes, no angle quotes, one emoji at most", () => {
    for (const t of FUNNEL_TEMPLATES) {
      for (const part of [t.subject, t.body_text]) {
        expect(part).not.toMatch(/[—«»]/);
      }
      expect([...t.body_text.matchAll(/\p{Extended_Pictographic}/gu)].length).toBeLessThanOrEqual(1);
    }
    const spanish = FUNNEL_TEMPLATES.filter((t) => t.locale === "es");
    for (const t of spanish) expect(t.body_text.startsWith("Hola {{name}},\n\n")).toBe(true);
  });

  test("the sentences the console fills in speak the language too", () => {
    expect(mail.es.twoFactorChange.enabled).toContain("verificación en dos pasos");
    expect(mail.it.funnel.firstMessage.outbound("10:42")).toBe("Il tuo primo messaggio è passato oggi da Eccos, alle 10:42.");
    expect(mail.pt.funnel.pausedOpening.neverActivated("+34 600")).toContain("14 dias");
    expect(mail.es.moment("sáb 28 nov", "10:42")).toBe("sáb 28 nov a las 10:42");
  });
});

describe("which language a send is written in", () => {
  test("the request's first, then the user's, then English", () => {
    expect(mailLocale("es", "it")).toBe("es");
    expect(mailLocale(undefined, "it")).toBe("it");
    expect(mailLocale(undefined, null)).toBe("en");
    expect(mailLocale(undefined, "fr")).toBe("en");
    expect(mailLocale(undefined)).toBe("en");
  });

  test("a request asks for a language by its cookie, else its Accept-Language, else nothing", () => {
    expect(detectLocale("eccos-locale=pt", "es")).toBe("pt");
    expect(detectLocale(undefined, "it-IT,it;q=0.9,en;q=0.5")).toBe("it");
    expect(detectLocale("a=b", "fr-FR,fr;q=0.9")).toBeUndefined();
    expect(detectLocale(null, null)).toBeUndefined();
    expect(detectLocale("eccos-locale=xx", "en")).toBe("en");
  });

  test("English keeps its template name; the others carry the language", () => {
    expect(providerTemplateId("verify-email")).toBe("verify-email");
    expect(providerTemplateId("verify-email", "en")).toBe("verify-email");
    expect(providerTemplateId("funnel-paused", "pt")).toBe("funnel-paused-pt");
  });
});

describe("the provider adapter", () => {
  const ENV = { RECCADO_API_KEY: "key", RECCADO_ENDPOINT: "https://mail.example.com/v1/mailboxes/m/transactional/messages" };
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });

  function provider(missing: string[] = [], error = "template_not_found") {
    const templates: string[] = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const { template } = JSON.parse(String(init?.body)) as { template: string };
      templates.push(template);
      return missing.includes(template)
        ? new Response(JSON.stringify({ status: "rejected", error }), { status: 403 })
        : new Response(JSON.stringify({ status: "sent" }), { status: 200 });
    }) as typeof fetch;
    return templates;
  }
  const message = (locale?: Locale) => ({
    template: "verify-email" as const,
    locale,
    to: "ana@example.com",
    variables: { name: "Ana", url: "https://console.example.com/x" },
    idempotencyKey: "k",
  });

  test("sends the language's template, and English's bare", async () => {
    const templates = provider();
    const sender = new ReccadoMailSender(ENV);
    await sender.sendTemplate(message("es"));
    await sender.sendTemplate(message("en"));
    await sender.sendTemplate(message());
    expect(templates).toEqual(["verify-email-es", "verify-email", "verify-email"]);
  });

  test("a language not registered yet goes out in English instead of failing", async () => {
    const templates = provider(["verify-email-it"]);
    const outcome = await new ReccadoMailSender(ENV).sendTemplate(message("it"));
    expect(outcome).toEqual({ status: "sent" });
    expect(templates).toEqual(["verify-email-it", "verify-email"]);
  });

  test("a language the key may not send yet falls back the same way", async () => {
    const templates = provider(["verify-email-pt"], "template_not_allowed");
    expect(await new ReccadoMailSender(ENV).sendTemplate(message("pt"))).toEqual({ status: "sent" });
    expect(templates).toEqual(["verify-email-pt", "verify-email"]);
  });

  test("English missing is still a broken deployment", async () => {
    provider(["verify-email"]);
    await expect(new ReccadoMailSender(ENV).sendTemplate(message("en"))).rejects.toMatchObject({ kind: "misconfiguration" });
  });
});

/* ─── Through Better Auth ─────────────────────────────────────────────────── */

async function setup(requestLocale?: Locale) {
  const db = new Database(":memory:");
  const sender = new CaptureMailSender();
  const make = (locale?: Locale) =>
    createAuth({
      database: db,
      secret: SECRET,
      baseURL: BASE_URL,
      trustedOrigins: [BASE_URL],
      mcpResource: "http://localhost:8788/mcp",
      mail: sender,
      requestLocale: locale,
    });
  const auth = make(requestLocale);
  await (await getMigrations(auth.options)).runMigrations();
  return { db, sender, make };
}

const post = (auth: { handler: (r: Request) => Promise<Response> }, path: string, body: unknown, cookie?: string) =>
  auth.handler(
    new Request(`${BASE_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    }),
  );
const signUp = (auth: Parameters<typeof post>[0], email: string) => post(auth, "/sign-up/email", { email, password: PASSWORD, name: "Ana López" });
const storedTimeZone = (db: Database, email: string) =>
  (db.query("select timeZone from user where email = ?").get(email) as { timeZone: string | null }).timeZone;
const storedLocale = (db: Database, email: string) => (db.query("select locale from user where email = ?").get(email) as { locale: string | null }).locale;

describe("sign-up", () => {
  test("stores the language the request asked for and writes the verification mail in it", async () => {
    const { db, sender, make } = await setup();
    await signUp(make("es"), "ana@example.com");
    expect(storedLocale(db, "ana@example.com")).toBe("es");
    expect(sender.sent[0]).toMatchObject({ template: "verify-email", locale: "es", to: "ana@example.com" });
  });

  test("a request that asks for no language stores none and mails in English", async () => {
    const { db, sender, make } = await setup();
    await signUp(make(undefined), "bea@example.com");
    expect(storedLocale(db, "bea@example.com")).toBeNull();
    expect(sender.sent[0]!.locale).toBe("en");
  });

  test("a client cannot choose it", async () => {
    const { db, make } = await setup();
    const res = await post(make("it"), "/sign-up/email", { email: "cy@example.com", password: PASSWORD, name: "Cy", locale: "pt" });
    expect(res.status).toBe(400);
    expect(db.query("select count(*) as n from user").get()).toEqual({ n: 0 });
    await signUp(make("it"), "cy@example.com");
    expect(storedLocale(db, "cy@example.com")).toBe("it");
  });

  test("the cookie and Accept-Language of the real request reach it", async () => {
    const { db } = await setup();
    const env = { DB: db as unknown as D1Database, BETTER_AUTH_SECRET: SECRET };
    const request = new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL, cookie: "eccos-locale=pt", "accept-language": "es" },
      body: JSON.stringify({ email: "dee@example.com", password: PASSWORD, name: "Dee" }),
    });
    await getAuthForRequest(request, env).handler(request);
    expect(storedLocale(db, "dee@example.com")).toBe("pt");
    const browser = new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL, "accept-language": "it-IT,it;q=0.9" },
      body: JSON.stringify({ email: "eli@example.com", password: PASSWORD, name: "Eli" }),
    });
    await getAuthForRequest(browser, env).handler(browser);
    expect(storedLocale(db, "eli@example.com")).toBe("it");
  });
});

describe("sign-in", () => {
  test("fills in an empty language, and leaves a stored one alone", async () => {
    const { db, make } = await setup();
    await signUp(make(undefined), "fay@example.com");
    await signUp(make("es"), "gus@example.com");
    db.query('update user set "emailVerified" = 1').run();
    await post(make("pt"), "/sign-in/email", { email: "fay@example.com", password: PASSWORD });
    await post(make("pt"), "/sign-in/email", { email: "gus@example.com", password: PASSWORD });
    expect(storedLocale(db, "fay@example.com")).toBe("pt");
    expect(storedLocale(db, "gus@example.com")).toBe("es");
  });
});

describe("mail within a request", () => {
  test("a reset follows the request, else what the user stored, else English", async () => {
    const { db, sender, make } = await setup();
    await signUp(make("it"), "hal@example.com");
    db.query('update user set "emailVerified" = 1').run();
    sender.sent.length = 0;
    const reset = (locale?: Locale) => post(make(locale), "/request-password-reset", { email: "hal@example.com", redirectTo: `${BASE_URL}/reset` });
    await reset("pt");
    await reset(undefined);
    db.query("update user set locale = null").run();
    await reset(undefined);
    expect(sender.sent.map((m) => [m.template, m.locale])).toEqual([
      ["reset-password", "pt"],
      ["reset-password", "it"],
      ["reset-password", "en"],
    ]);
  });

  test("a resent verification follows the same rule", async () => {
    const { db, sender, make } = await setup();
    await signUp(make("es"), "ivo@example.com");
    sender.sent.length = 0;
    await post(make(undefined), "/send-verification-email", { email: "ivo@example.com" });
    await post(make("pt"), "/send-verification-email", { email: "ivo@example.com" });
    expect(sender.sent.map((m) => m.locale)).toEqual(["es", "pt"]);
    expect(storedLocale(db, "ivo@example.com")).toBe("es");
  });

  test("an invitation is written in the inviter's request language", async () => {
    const { db, sender, make } = await setup();
    await signUp(make("es"), "jo@example.com");
    db.query('update user set "emailVerified" = 1').run();
    const cookie = (await post(make("es"), "/sign-in/email", { email: "jo@example.com", password: PASSWORD })).headers.get("set-cookie")!.split(";")[0]!;
    enrollTotp(db, "jo@example.com");
    const headers = new Headers({ cookie });
    const org = (await make("es").api.createOrganization({ body: { name: "Acme", slug: "acme" }, headers })) as { id: string };
    await make("it").api.createInvitation({ body: { email: "kim@example.com", role: "viewer", organizationId: org.id }, headers });
    await make(undefined).api.createInvitation({ body: { email: "lou@example.com", role: "viewer", organizationId: org.id }, headers });
    const invites = sender.sent.filter((m) => m.template === "invite-member");
    expect(invites.map((m) => [m.to, m.locale])).toEqual([
      ["kim@example.com", "it"],
      ["lou@example.com", "es"],
    ]);
  });

  test("the two-factor code and the change notice follow the request, then the user", async () => {
    const { db, sender, make } = await setup();
    await signUp(make("pt"), "mia@example.com");
    db.query('update user set "emailVerified" = 1').run();
    const cookie = (await post(make("pt"), "/sign-in/email", { email: "mia@example.com", password: PASSWORD })).headers.get("set-cookie")!.split(";")[0]!;
    await post(make("es"), "/two-factor/send-enable-code", { password: PASSWORD }, cookie);
    db.query("delete from verification").run();
    await post(make(undefined), "/two-factor/send-enable-code", { password: PASSWORD }, cookie);
    const codes = sender.sent.filter((m) => m.template === "two-factor-code");
    expect(codes.map((m) => m.locale)).toEqual(["es", "pt"]);

    // Finish the setup: the notice that follows is written in the request's language, else the user's.
    db.query("delete from verification").run();
    await post(make("it"), "/two-factor/send-enable-code", { password: PASSWORD }, cookie);
    const emailCode = sender.sent.filter((m) => m.template === "two-factor-code").at(-1)!.variables.code;
    const enable = (await (await post(make("it"), "/two-factor/enable", { password: PASSWORD, emailCode }, cookie)).json()) as { totpURI: string };
    const secret = rawSecret(enable.totpURI);
    const totp = (await make("it").api.generateTOTP({ body: { secret } })).code;
    expect((await post(make("it"), "/two-factor/verify-totp", { code: totp }, cookie)).status).toBe(200);
    const notice = sender.sent.filter((m) => m.template === "two-factor-changed").at(-1)!;
    expect(notice.locale).toBe("it");
    expect(notice.variables.change).toBe(mail.it.twoFactorChange.enabled);
  });
});

/** The raw secret behind an `otpauth://` URI, which carries it base32-encoded. */
function rawSecret(totpURI: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of new URL(totpURI).searchParams.get("secret")!.replace(/=+$/, "")) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const bytes = bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

describe("the switchers", () => {
  async function member() {
    const ctx = await setup();
    const auth = ctx.make("es");
    await signUp(auth, "ned@example.com");
    ctx.db.query('update user set "emailVerified" = 1').run();
    const cookie = (await post(auth, "/sign-in/email", { email: "ned@example.com", password: PASSWORD })).headers.get("set-cookie")!.split(";")[0]!;
    const request = new Request(`${BASE_URL}/`, { headers: { cookie } });
    return { ...ctx, auth, request };
  }

  test("a change of language is stored for the signed-in user", async () => {
    const { db, auth, request } = await member();
    expect(await saveUserLocale(auth, request, "it")).toBe(true);
    expect(storedLocale(db, "ned@example.com")).toBe("it");
  });

  test("a language the console does not speak, or nobody signed in, stores nothing", async () => {
    const { db, auth, request } = await member();
    expect(await saveUserLocale(auth, request, "fr")).toBe(false);
    expect(await saveUserLocale(auth, new Request(`${BASE_URL}/`), "it")).toBe(false);
    expect(storedLocale(db, "ned@example.com")).toBe("es");
  });

  test("the browser's zone is stored canonically for the signed-in user", async () => {
    const { db, auth, request } = await member();
    expect(await saveUserTimeZone(auth, request, "america/sao_paulo")).toBe(true);
    expect(storedTimeZone(db, "ned@example.com")).toBe("America/Sao_Paulo");
    expect(await saveUserTimeZone(auth, request, "America/Sao_Paulo")).toBe(true);
    expect(storedTimeZone(db, "ned@example.com")).toBe("America/Sao_Paulo");
  });

  test("a fixed offset, an unknown zone, or nobody signed in stores nothing", async () => {
    const { db, auth, request } = await member();
    expect(await saveUserTimeZone(auth, request, "+02:00")).toBe(false);
    expect(await saveUserTimeZone(auth, request, "Mars/Olympus")).toBe(false);
    expect(await saveUserTimeZone(auth, new Request(`${BASE_URL}/`), "Europe/Madrid")).toBe(false);
    expect(storedTimeZone(db, "ned@example.com")).toBeNull();
  });
});
