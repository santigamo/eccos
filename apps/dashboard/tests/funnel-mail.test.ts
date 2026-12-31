import { beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import type { FunnelMailInput } from "@eccos/gateway-contract/funnel-mail";
import { CaptureMailSender, MailProviderError, TEMPLATE_VARIABLES, type MailSender } from "../src/auth/mail";
import { funnelDeps, funnelMailSender, funnelRecipients, sendFunnelEmail, type FunnelDeps } from "../src/server/funnel-mail";
import { NOT_CONNECTED_DELAY_MS, NOT_CONNECTED_FROM, NOT_CONNECTED_WINDOW_MS, runNotConnected } from "../src/server/funnel-not-connected";
import { noteConnectError, RECOVERY_DELAY_MS, runDueRecoveries, scheduleRecovery } from "../src/server/funnel-recovery";

import { FUNNEL_TEMPLATES } from "../src/server/funnel-templates";

/** The D1 statement surface the funnel code uses, over bun:sqlite. */
function d1(db: Database): D1Database {
  return {
    prepare(sql: string) {
      const statement = db.prepare(sql);
      return {
        bind: (...params: Array<string | number | null>) => ({
          first: async () => statement.get(...params) ?? null,
          all: async () => ({ results: statement.all(...params) }),
          run: async () => statement.run(...params),
        }),
      };
    },
  } as unknown as D1Database;
}

const NOW = Date.UTC(2026, 10, 25, 9, 42); // Wed 25 Nov, 10:42 in Madrid
const HOUR = 60 * 60 * 1000;

let sqlite: Database;
let mail: CaptureMailSender;
let phones: { displayPhoneNumber: string }[];
let billingStatus: string;
let creemStatus: Record<string, string>;

function deps(overrides: Partial<FunnelDeps> = {}): FunnelDeps {
  return {
    db: d1(sqlite),
    mail,
    origin: "https://console.eccos.chat",
    now: () => NOW,
    creem: () => ({ subscription: async (id: string) => ({ id, status: creemStatus[id] }) as never }),
    gateway: {
      getOrganizationAccountLink: async (org: string) => (org === "org_1" ? { accountId: "acc_1", status: "active" } : null),
      listAccountResources: async () => ({ phones }) as never,
      getAccountBilling: async () => ({ billingStatus }) as never,
      getConnectLink: async () => null,
    },
    ...overrides,
  };
}

beforeEach(() => {
  sqlite = new Database(":memory:");
  sqlite.exec(`create table "user" ("id" text primary key, "name" text, "email" text, "emailVerified" integer, "locale" text, "timeZone" text);
    create table "organization" ("id" text primary key, "createdAt" text);
    create table "member" ("id" text primary key, "organizationId" text, "userId" text, "role" text);`);
  sqlite.exec(readFileSync(new URL("../migrations/0007_funnel_mail.sql", import.meta.url), "utf8"));
  const user = sqlite.prepare(`insert into "user" values (?, ?, ?, ?, null, null)`);
  const member = sqlite.prepare(`insert into "member" values (?, ?, ?, ?)`);
  user.run("u1", "Marta López", "marta@clinicanorte.es", 1);
  user.run("u2", "Leo", "leo@clinicanorte.es", 1);
  user.run("u3", "Ana", "ana@clinicanorte.es", 1);
  user.run("u4", "Unverified", "nope@clinicanorte.es", 0);
  member.run("m1", "org_1", "u1", "owner");
  member.run("m2", "org_1", "u2", "member, admin");
  member.run("m3", "org_1", "u3", "member");
  member.run("m4", "org_1", "u4", "admin");
  mail = new CaptureMailSender();
  phones = [{ displayPhoneNumber: "+34 612 345 678" }];
  billingStatus = "setup";
  creemStatus = {};
});

const activated: FunnelMailInput = {
  kind: "activated",
  organizationId: "org_1",
  accountId: "acc_1",
  activatedAt: NOW,
  via: "outbound",
  windowEndsAt: NOW + 72 * HOUR,
};

function render(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in variables)) throw new Error(`missing ${key}`);
    return variables[key];
  });
}

describe("templates", () => {
  test("each declares exactly the variables the console sends", () => {
    for (const t of FUNNEL_TEMPLATES) {
      const used = new Set([...`${t.subject}${t.body_text}${t.body_html}`.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
      expect([...used].sort()).toEqual([...TEMPLATE_VARIABLES[t.template]].sort());
    }
  });

  test("the copy keeps to the voice: no em dashes, at most one emoji", () => {
    for (const t of FUNNEL_TEMPLATES) {
      expect(t.body_text).not.toContain("—");
      expect([...t.body_text.matchAll(/\p{Extended_Pictographic}/gu)].length).toBeLessThanOrEqual(1);
    }
  });

  test("the activated email renders the sent variables in both parts", async () => {
    await sendFunnelEmail(deps(), activated);
    const sent = mail.sent[0];
    const template = FUNNEL_TEMPLATES.find((t) => t.template === sent.template && t.locale === "en")!;
    const text = render(template.body_text, sent.variables);
    expect(text).toContain("Hi Marta,");
    expect(text).toContain("Your first message went through Eccos today at 10:42. Your number +34 612 345 678 is set up and working.");
    expect(text).toContain("until Sat 28 Nov at 10:42.");
    expect(text).toContain("Start subscription: https://console.eccos.chat/billing");
    expect(render(template.body_html, sent.variables)).toContain('href="https://console.eccos.chat/billing"');
  });

  test("the paused opening follows why it paused", async () => {
    billingStatus = "paused";
    await sendFunnelEmail(deps(), { kind: "paused", organizationId: "org_1", accountId: "acc_1", pausedAt: NOW, reason: "window_ended" });
    expect(mail.sent[0].variables.opening).toBe("Your setup window ended today at 10:42, so +34 612 345 678 is paused.");
  });

  test("the day-12 warning names both dates and links to Numbers", async () => {
    await sendFunnelEmail(deps(), {
      kind: "never_activated_warning",
      organizationId: "org_1",
      accountId: "acc_1",
      connectedAt: NOW - 12 * 24 * HOUR,
      pausesAt: NOW + 2 * 24 * HOUR,
    });
    expect(mail.sent[0].variables).toMatchObject({ connected_on: "13 Nov", pauses_on: "Fri 27 Nov", url: "https://console.eccos.chat/numbers" });
  });

  test("the day-2 nudge names the number and links to the setup's live test, until the account subscribes", async () => {
    const nudge = { kind: "activation_nudge", organizationId: "org_1", accountId: "acc_1", connectedAt: NOW - 2 * 24 * HOUR } as const;
    await sendFunnelEmail(deps(), nudge);
    const sent = mail.sent[0];
    expect(sent).toMatchObject({ template: "funnel-activation-nudge", variables: { phone: "+34 612 345 678", url: "https://console.eccos.chat/setup" } });
    const template = FUNNEL_TEMPLATES.find((t) => t.template === sent.template && t.locale === "en")!;
    expect(render(template.body_text, sent.variables)).toContain("Your number +34 612 345 678 is connected to Eccos");
    expect(render(template.body_html, sent.variables)).toContain('<a href="https://console.eccos.chat/setup"');
    billingStatus = "active";
    expect(await sendFunnelEmail(deps(), nudge)).toEqual({ status: "skipped", reason: "subscribed" });
  });
});

describe("recipients", () => {
  test("owners and admins with a verified address, by first name", async () => {
    expect(await funnelRecipients(d1(sqlite), "org_1")).toEqual([
      { email: "marta@clinicanorte.es", name: "Marta", locale: "en", timeZone: "Europe/Madrid" },
      { email: "leo@clinicanorte.es", name: "Leo", locale: "en", timeZone: "Europe/Madrid" },
    ]);
  });

  test("a call for an account the organization does not own sends nothing", async () => {
    expect(await sendFunnelEmail(deps(), { ...activated, organizationId: "org_2" })).toEqual({ status: "skipped", reason: "not_linked" });
    expect(mail.sent).toHaveLength(0);
  });
});

describe("idempotency", () => {
  test("the same account and kind is sent once", async () => {
    expect(await sendFunnelEmail(deps(), activated)).toEqual({ status: "sent", recipients: 2 });
    expect(await sendFunnelEmail(deps(), activated)).toEqual({ status: "duplicate" });
    expect(mail.sent).toHaveLength(2);
  });

  test("the provider key is stable per recipient and account", async () => {
    const failing: MailSender = {
      async sendTemplate(msg) {
        mail.sent.push(msg);
        if (msg.to.startsWith("leo")) throw new MailProviderError("quota_exceeded", "quota");
        return { status: "sent" };
      },
    };
    await expect(sendFunnelEmail(deps({ mail: failing }), activated)).rejects.toThrow("quota");
    await sendFunnelEmail(deps(), activated);
    expect(mail.sent[0].idempotencyKey).toBe(mail.sent[2].idempotencyKey);
    expect(mail.sent.filter((m) => m.to.startsWith("leo")).map((m) => m.idempotencyKey)).toHaveLength(2);
  });

  test("a 409 means that recipient already had it", async () => {
    const conflict: MailSender = {
      async sendTemplate() {
        throw new MailProviderError("idempotency_conflict", "conflict");
      },
    };
    expect(await sendFunnelEmail(deps({ mail: conflict }), activated)).toEqual({ status: "sent", recipients: 2 });
  });

  test("a warning is dropped once the account subscribed", async () => {
    billingStatus = "active";
    const result = await sendFunnelEmail(deps(), { kind: "window_ending", organizationId: "org_1", accountId: "acc_1", windowEndsAt: NOW });
    expect(result).toEqual({ status: "skipped", reason: "subscribed" });
  });

  test("the paused email is dropped once the account paid, and sent while it is still paused", async () => {
    const paused: FunnelMailInput = { kind: "paused", organizationId: "org_1", accountId: "acc_1", pausedAt: NOW, reason: "window_ended" };
    billingStatus = "active";
    expect(await sendFunnelEmail(deps(), paused)).toEqual({ status: "skipped", reason: "subscribed" });
    billingStatus = "paused";
    expect(await sendFunnelEmail(deps(), paused)).toEqual({ status: "sent", recipients: 2 });
  });
});

describe("not connected", () => {
  const signedUp = (org: string, at: number, ...owners: string[]) => {
    sqlite.query(`insert into "organization" values (?, ?)`).run(org, new Date(at).toISOString());
    for (const user of owners) sqlite.query(`insert into "member" values (?, ?, ?, 'owner')`).run(`${org}:${user}`, org, user);
  };
  const run = (now: number, wabas: unknown[] = [], linkState: string | null = null) =>
    runNotConnected(
      deps({
        now: () => now,
        gateway: {
          getOrganizationAccountLink: async (org: string) => ({ accountId: `acc_${org}`, status: "active" }) as never,
          listAccountResources: async () => ({ wabas }) as never,
          getAccountBilling: async () => null as never,
          getConnectLink: async () => (linkState ? { state: linkState } : null) as never,
        },
      }),
    );
  const LATER = NOT_CONNECTED_FROM + 30 * 24 * HOUR;

  test("writes once, the day after sign-up, to a workspace that never tried", async () => {
    signedUp("org_1", LATER);
    await run(LATER + NOT_CONNECTED_DELAY_MS - 1);
    expect(mail.sent).toHaveLength(0);
    await run(LATER + NOT_CONNECTED_DELAY_MS);
    expect(mail.sent.map((m) => m.to)).toEqual(["marta@clinicanorte.es", "leo@clinicanorte.es"]);
    expect(mail.sent[0]).toMatchObject({ template: "funnel-not-connected", variables: { name: "Marta", url: "https://console.eccos.chat/numbers" } });
    await run(LATER + NOT_CONNECTED_DELAY_MS + HOUR);
    expect(mail.sent).toHaveLength(2);
  });

  test("starts after the holidays, with who signed up in the week before, and no one older", async () => {
    signedUp("org_1", NOT_CONNECTED_FROM - 3 * 24 * HOUR);
    signedUp("org_old", NOT_CONNECTED_FROM - NOT_CONNECTED_WINDOW_MS, "u3");
    await run(NOT_CONNECTED_FROM - 1);
    expect(mail.sent).toHaveLength(0);
    await run(NOT_CONNECTED_FROM);
    expect(mail.sent.map((m) => m.to)).toEqual(["marta@clinicanorte.es", "leo@clinicanorte.es"]);
  });

  test("leaves out who tried to connect, in this workspace or another of theirs", async () => {
    signedUp("org_1", LATER);
    signedUp("org_2", LATER - 90 * 24 * HOUR, "u1");
    await scheduleRecovery(d1(sqlite), { accountId: "acc_org_2", organizationId: "org_2" }, LATER);
    await run(LATER + NOT_CONNECTED_DELAY_MS);
    expect(mail.sent).toHaveLength(0);
  });

  test("leaves out a workspace with a WhatsApp account, or with a link waiting to be used", async () => {
    signedUp("org_1", LATER);
    await run(LATER + NOT_CONNECTED_DELAY_MS, [{ wabaId: "waba-1" }]);
    await run(LATER + NOT_CONNECTED_DELAY_MS, [], "pending");
    await run(LATER + NOT_CONNECTED_DELAY_MS, [], "opened");
    expect(mail.sent).toHaveLength(0);
    await run(LATER + NOT_CONNECTED_DELAY_MS, [], "expired");
    expect(mail.sent).toHaveLength(2);
  });

  test("writes once to who owns two new workspaces", async () => {
    signedUp("org_a", LATER, "u3");
    signedUp("org_b", LATER, "u3");
    await run(LATER + NOT_CONNECTED_DELAY_MS);
    await run(LATER + NOT_CONNECTED_DELAY_MS + HOUR);
    expect(mail.sent.map((m) => m.to)).toEqual(["ana@clinicanorte.es"]);
  });

  test("a failed send is tried again on the next run", async () => {
    signedUp("org_1", LATER);
    const send = mail.sendTemplate.bind(mail);
    mail.sendTemplate = async () => {
      throw new MailProviderError("quota_exceeded", "quota");
    };
    await run(LATER + NOT_CONNECTED_DELAY_MS);
    mail.sendTemplate = send;
    await run(LATER + NOT_CONNECTED_DELAY_MS + HOUR);
    expect(mail.sent).toHaveLength(2);
  });
});

describe("recovery", () => {
  test("goes out 2 hours after the first try, with the cause Meta reported", async () => {
    phones = [];
    await scheduleRecovery(d1(sqlite), { accountId: "acc_1", organizationId: "org_1" }, NOW - RECOVERY_DELAY_MS);
    await scheduleRecovery(d1(sqlite), { accountId: "acc_1", organizationId: "org_1" }, NOW);
    await noteConnectError(d1(sqlite), "acc_1", "3441067");
    await runDueRecoveries(deps());
    expect(mail.sent.map((m) => m.template)).toEqual(["funnel-recovery", "funnel-recovery"]);
    expect(mail.sent[0].variables.situation).toStartWith(
      "I saw your number did not get connected. It looks like another WhatsApp provider is still holding it.",
    );
    expect(mail.sent[0].variables.url).toBe("https://console.eccos.chat/numbers");
    await runDueRecoveries(deps());
    expect(mail.sent).toHaveLength(2);
  });

  test("waits until it is due", async () => {
    phones = [];
    await scheduleRecovery(d1(sqlite), { accountId: "acc_1", organizationId: "org_1" }, NOW - HOUR);
    await runDueRecoveries(deps());
    expect(mail.sent).toHaveLength(0);
  });

  test("is dropped once a number is connected", async () => {
    await scheduleRecovery(d1(sqlite), { accountId: "acc_1", organizationId: "org_1" }, NOW - RECOVERY_DELAY_MS);
    await runDueRecoveries(deps());
    phones = [];
    await runDueRecoveries(deps());
    expect(mail.sent).toHaveLength(0);
  });
});

test("only a production console with the funnel key sends real mail", () => {
  const key = { FUNNEL_RECCADO_API_KEY: "k", FUNNEL_RECCADO_ENDPOINT: "https://mail.example.com/v1/mailboxes/m/transactional/messages" };
  expect(funnelMailSender({ ...key, BETTER_AUTH_URL: "http://localhost:3000" }).constructor.name).toBe("ConsoleMailSender");
  expect(funnelMailSender({ BETTER_AUTH_URL: "https://console.eccos.chat" }).constructor.name).toBe("ConsoleMailSender");
  expect(funnelMailSender({ ...key, BETTER_AUTH_URL: "https://console.eccos.chat" }).constructor.name).toBe("ReccadoMailSender");
});

describe("recipient language", () => {
  test("each recipient gets the email in the language stored on their user, English without one", async () => {
    sqlite.query(`update "user" set "locale" = 'es' where "id" = 'u2'`).run();
    await sendFunnelEmail(deps(), activated);
    const [marta, leo] = mail.sent;
    expect(marta).toMatchObject({ to: "marta@clinicanorte.es", locale: "en", template: "funnel-activated" });
    expect(marta.variables.first_message).toBe("Your first message went through Eccos today at 10:42.");
    expect(leo).toMatchObject({ to: "leo@clinicanorte.es", locale: "es", template: "funnel-activated" });
    expect(leo.variables).toMatchObject({
      first_message: "Tu primer mensaje ha pasado hoy por Eccos, a las 10:42.",
      window_ends: "sáb 28 nov a las 10:42",
      url: "https://console.eccos.chat/billing",
    });
  });

  test("times read in the zone stored on the user, Madrid without one", async () => {
    sqlite.query(`update "user" set "timeZone" = 'America/Sao_Paulo' where "id" = 'u2'`).run();
    await sendFunnelEmail(deps(), activated);
    const [marta, leo] = mail.sent;
    expect(marta.variables.first_message).toBe("Your first message went through Eccos today at 10:42.");
    expect(leo.variables.first_message).toBe("Your first message went through Eccos today at 06:42.");
  });

  test("dates follow the language", async () => {
    sqlite.query(`update "user" set "locale" = 'it' where "id" = 'u1'`).run();
    sqlite.query(`update "user" set "locale" = 'pt' where "id" = 'u2'`).run();
    await sendFunnelEmail(deps(), {
      kind: "never_activated_warning",
      organizationId: "org_1",
      accountId: "acc_1",
      connectedAt: NOW - 12 * 24 * HOUR,
      pausesAt: NOW + 2 * 24 * HOUR,
    });
    expect(mail.sent.map((m) => [m.locale, m.variables.connected_on, m.variables.pauses_on])).toEqual([
      ["it", "13 nov", "ven 27 nov"],
      ["pt", "13 de nov.", "sex. 27 de nov."],
    ]);
  });

  test("the recovery note's opening speaks the language, with the cause", async () => {
    phones = [];
    sqlite.query(`update "user" set "locale" = 'es' where "id" = 'u1'`).run();
    await scheduleRecovery(d1(sqlite), { accountId: "acc_1", organizationId: "org_1" }, NOW - RECOVERY_DELAY_MS);
    await noteConnectError(d1(sqlite), "acc_1", "3441075");
    await runDueRecoveries(deps());
    expect(mail.sent[0].variables.situation).toStartWith("He visto que tu número no ha llegado a conectarse. Parece que Meta ha pedido el PIN");
    expect(mail.sent[1].variables.situation).toStartWith("I saw your number did not get connected. It looks like Meta asked");
  });

  test("a user with no name is greeted in their language", async () => {
    sqlite.query(`update "user" set "name" = ' ', "locale" = 'it' where "id" = 'u1'`).run();
    expect((await funnelRecipients(d1(sqlite), "org_1"))[0]).toEqual({ email: "marta@clinicanorte.es", name: "a tutti", locale: "it", timeZone: "Europe/Madrid" });
  });
});

describe("cancellation", () => {
  const cancelled: FunnelMailInput = { kind: "cancelled", organizationId: "org_1", accountId: "acc_1", subscriptionId: "sub_1" };

  test("asks why in each recipient's language, as a plain note with no link", async () => {
    creemStatus.sub_1 = "scheduled_cancel";
    sqlite.query(`update "user" set "locale" = 'es' where "id" = 'u2'`).run();
    expect(await sendFunnelEmail(deps(), cancelled)).toEqual({ status: "sent", recipients: 2 });
    expect(mail.sent.map((m) => [m.template, m.locale, m.variables])).toEqual([
      ["funnel-cancelled", "en", { name: "Marta" }],
      ["funnel-cancelled", "es", { name: "Leo" }],
    ]);
    const spanish = FUNNEL_TEMPLATES.find((t) => t.id === "funnel-cancelled-es")!;
    expect(spanish.body_text).toContain("He visto que has cancelado la suscripción.");
    expect(spanish.body_html).not.toContain("<a ");
  });

  test("is dropped unless Creem still has that subscription cancelled, whatever the stored status", async () => {
    billingStatus = "cancelled";
    creemStatus.sub_2 = "scheduled_cancel";
    for (const status of ["active", "canceled"]) {
      creemStatus.sub_1 = status;
      expect(await sendFunnelEmail(deps(), cancelled)).toEqual({ status: "skipped", reason: "subscribed" });
    }
    expect(await sendFunnelEmail(deps({ creem: () => null }), cancelled)).toEqual({ status: "skipped", reason: "subscribed" });
    expect(mail.sent).toEqual([]);
  });

  test("a half-set billing config fails only the cancellation, never the other emails", async () => {
    const { creem } = funnelDeps({ DB: d1(sqlite), CREEM_API_KEY: "creem_key" } as unknown as Cloudflare.Env);
    expect(await sendFunnelEmail(deps({ creem }), activated)).toEqual({ status: "sent", recipients: 2 });
    await expect(sendFunnelEmail(deps({ creem }), cancelled)).rejects.toThrow("CREEM_WEBHOOK_SECRET");
  });

  test("is sent once per subscription, each under its own provider key", async () => {
    creemStatus = { sub_1: "scheduled_cancel", sub_2: "scheduled_cancel" };
    await sendFunnelEmail(deps(), cancelled);
    expect(await sendFunnelEmail(deps(), cancelled)).toEqual({ status: "duplicate" });
    await sendFunnelEmail(deps(), { ...cancelled, subscriptionId: "sub_2" });
    expect(new Set(mail.sent.map((m) => m.idempotencyKey)).size).toBe(4);
  });
});

describe("proactive alerts (eccos-vocc.14)", () => {
  const blocked: FunnelMailInput = {
    kind: "proactive_alert",
    organizationId: "org_1",
    accountId: "acc_1",
    alert: { category: "send_blocked", wabaId: "1001", phoneNumberId: "2002", displayPhoneNumber: "+34 612 345 678", code: "10", raisedAt: NOW },
  };

  test("each recipient gets the alert email in their language, linking to the fix", async () => {
    sqlite.query(`update "user" set "locale" = 'es' where "id" = 'u1'`).run();
    expect(await sendFunnelEmail(deps(), blocked)).toEqual({ status: "sent", recipients: 2 });
    expect(mail.sent.map((m) => [m.template, m.locale])).toEqual([
      ["funnel-alert", "es"],
      ["funnel-alert", "en"],
    ]);
    expect(Object.keys(mail.sent[0].variables).sort()).toEqual([...TEMPLATE_VARIABLES["funnel-alert"]].sort());
    expect(mail.sent[0].variables.situation).toBe(
      "Meta está rechazando los mensajes que envía +34 612 345 678 (error #10), así que no sale nada de lo que envías por Eccos.",
    );
    expect(mail.sent[1].variables.url).toBe("https://console.eccos.chat/numbers?wabaId=1001&test=2002");
  });

  test("a billing alert's action names the portfolio that owns the account, only once Meta has said", async () => {
    await sendFunnelEmail(deps(), { ...blocked, alert: { ...blocked.alert, ownerBusiness: { id: "900100200", name: "Example Group" } } });
    expect(mail.sent[1].variables.action).toBe(
      "The steps to fix it in Meta are on your number in Eccos. Fix the billing in the portfolio Example Group (ID 900100200), the one that owns this WhatsApp account.",
    );
    mail.sent.length = 0;
    await sendFunnelEmail(deps(), { ...blocked, alert: { ...blocked.alert, raisedAt: NOW + 1 } });
    expect(mail.sent[1].variables.action).toBe("The steps to fix it in Meta are on your number in Eccos.");
  });

  test("is sent once per raise, whatever the billing status, and a week's later raise is a new email", async () => {
    billingStatus = "active";
    expect(await sendFunnelEmail(deps(), blocked)).toEqual({ status: "sent", recipients: 2 });
    expect(await sendFunnelEmail(deps(), blocked)).toEqual({ status: "duplicate" });
    const later: FunnelMailInput = { ...blocked, alert: { ...blocked.alert, raisedAt: NOW + 7 * 24 * HOUR } };
    expect(await sendFunnelEmail(deps(), later)).toEqual({ status: "sent", recipients: 2 });
    expect(new Set(mail.sent.map((m) => m.idempotencyKey)).size).toBe(4);
  });

  test("reads nothing more from the gateway than the link: the alert carries its number", async () => {
    const gateway = { ...deps().gateway, listAccountResources: async () => Promise.reject(new Error("not needed")) };
    expect(await sendFunnelEmail(deps({ gateway }), blocked)).toEqual({ status: "sent", recipients: 2 });
  });

  test("an account-wide alert links to Numbers and names no number", async () => {
    await sendFunnelEmail(deps(), {
      ...blocked,
      alert: { category: "connect_failed", wabaId: null, phoneNumberId: null, displayPhoneNumber: null, code: "3441067", raisedAt: NOW },
    });
    expect(mail.sent[0].variables).toMatchObject({
      situation: "Meta stopped your last two attempts to connect a number (error #3441067).",
      url: "https://console.eccos.chat/numbers",
    });
  });
});
