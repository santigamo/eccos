import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { broadcastTemplates } from "../src/lib/broadcast-draft";
import { longDate, weekdayDate, weekdayTime } from "../src/i18n/format";
import { replyOutcome } from "../src/lib/setup-test";
import { errors } from "../src/messages/errors";
import { templates } from "../src/messages/templates";

describe("one date implementation for every locale", () => {
  const at = Date.UTC(2026, 10, 28, 9, 42);

  test("the day reads in the language and the zone", () => {
    expect(longDate("en", "UTC", at)).toBe("28 Nov 2026");
    expect(longDate("es", "UTC", at)).toContain("2026");
    expect(weekdayDate("en", "UTC", at)).toBe("Sat 28 Nov");
    expect(weekdayDate("es", "UTC", at)).toMatch(/^sáb/);
    expect(weekdayDate("it", "UTC", at)).toMatch(/^sab/);
    expect(weekdayDate("pt", "UTC", at)).toMatch(/^sáb/);
    expect(weekdayDate("en", "Pacific/Kiritimati", Date.UTC(2026, 10, 28, 23))).toBe("Sun 29 Nov");
  });

  test("the joiner words the day and the time", () => {
    expect(weekdayTime("es", "Europe/Madrid", at, (day, time) => `${day} a las ${time}`)).toBe("sáb 28 nov a las 10:42");
  });
});

test("a template the console cannot build is explained in the active language", () => {
  const body = [{ type: "BODY", text: "Hi {{1}}" }];
  const rows = [{ name: "b", status: "APPROVED", category: "AUTHENTICATION", components: body }];
  const english = broadcastTemplates(rows).unavailable[0]?.reason;
  const spanish = broadcastTemplates(rows, templates.es.rules).unavailable[0]?.reason;
  expect(spanish).toBeTruthy();
  expect(spanish).not.toBe(english);
});

test("a failed test send names Meta's refusal in the active language", () => {
  const row = {
    transport_message_id: "wamid.1",
    status: "failed",
    error: null,
    trail: [{ type: "failed", at: 1, errorCode: "131047" }],
  } as unknown as NonNullable<Parameters<typeof replyOutcome>[0]>;
  const english = replyOutcome(row);
  const spanish = replyOutcome(row, errors.es.meta);
  expect(english).toMatchObject({ state: "failed", reason: "Outside the 24-hour window" });
  expect(spanish).toMatchObject({ state: "failed", reason: "Fuera de la ventana de 24 horas" });
});

describe("one term per concept per language", () => {
  const root = join(import.meta.dir, "../src/messages");
  /** connect-flow and connect-link quote Meta's and Facebook's own labels, which keep their wording. */
  const own = readdirSync(root).filter((area) => area !== "connect-flow" && area !== "connect-link");
  const retired: Record<string, RegExp> = {
    pt: /encaminh|autenticação de dois fatores|WhatsApp Manager|\b[Aa] Eccos|\b(da|na|pela) Eccos|envios? em massa|\b[Cc]allbacks?\b|handshake|jitter/,
    es: /WhatsApp Manager|autenticación de dos factores|autenticación en dos pasos|\b[Cc]allbacks?\b|handshake|jitter/,
    it: /Gestione WhatsApp|autenticazione a due fattori|\b[Bb]roadcasts?\b(?!\s*:)|\b[Bb]atch\b(?!\s*:)|trail: "Cronologia"|\b[Cc]allbacks?\b|handshake|jitter/,
  };

  for (const [locale, pattern] of Object.entries(retired)) {
    test(`${locale} keeps to the glossary`, () => {
      const found = own.filter((area) => pattern.test(readFileSync(join(root, area, `${locale}.ts`), "utf8")));
      expect(found).toEqual([]);
    });
  }
});
