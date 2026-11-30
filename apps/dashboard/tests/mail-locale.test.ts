/**
 * The console's emails in the recipient's language: what each template says in each
 * language, which language a send picks (the request's, else the one stored on the
 * user, else English), and that the stored one follows sign-up, sign-in and the switchers.
 */

import { afterEach, describe, expect, test } from "bun:test";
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
import { detectLocale, LOCALES, type Locale } from "../src/i18n/locales";
import { mail } from "../src/messages/mail";
import { auth as authScreens } from "../src/messages/auth";
import { FUNNEL_TEMPLATES } from "../src/server/funnel-templates";

const SECRET = "test-secret-32-chars-minimum-length!!";
const BASE_URL = "http://localhost:3000";
const PASSWORD = "correct-horse-battery";

const ALL = [...AUTH_TEMPLATES, ...FUNNEL_TEMPLATES];
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].sort();

describe("every template, in every language", () => {
  test("there is one per template and language", () => {
    expect(ALL).toHaveLength(10 * LOCALES.length);
    expect(new Set(ALL.map((t) => t.id)).size).toBe(ALL.length);
  });

  test("each uses exactly the variables the console sends", () => {
    for (const t of ALL) {
      expect(placeholders(`${t.subject}${t.body_text}${t.body_html}`)).toEqual([...TEMPLATE_VARIABLES[t.template]].sort());
    }
  });

  test("the subject, the language tag and both parts speak the template's language", () => {
    for (const t of ALL) {
      expect(t.subject).toBe(mail[t.locale].templates[t.template].subject);
      expect(t.body_html).toContain(`<html lang="${t.locale}">`);
      expect(t.body_html).toContain(`<title>${t.subject}</title>`);
      const first = mail[t.locale].templates[t.template].blocks.find((b) => "p" in b);
      if (first && "p" in first) expect(t.body_text).toContain(first.p.replace(/\*\*|\[|\]\(.*?\)/g, ""));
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
      const blocks = mail[t.locale].templates[t.template].blocks;
      const variable = link[t.template] ?? "url";
      if (blocks.some((b) => "button" in b)) {
        expect(t.body_html).toContain(`href="{{${variable}}}"`);
        expect(t.body_text).toContain(`: {{${variable}}}`);
      }
      if (t.template === "two-factor-code") {
        expect(t.body_html).toContain("{{code}}");
        expect(t.body_text).toContain("{{code}}");
      }
    }
    // The recovery note links inline, in both parts.
    for (const t of FUNNEL_TEMPLATES.filter((t) => t.template === "funnel-recovery")) {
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

  function provider(missing: string[] = []) {
    const templates: string[] = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const { template } = JSON.parse(String(init?.body)) as { template: string };
      templates.push(template);
      return missing.includes(template)
        ? new Response(JSON.stringify({ status: "rejected", error: "template_not_found" }), { status: 403 })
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
  });
});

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
});
