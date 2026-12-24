import { describe, expect, test } from "bun:test";
import type { TemplateVariables } from "@eccos/core/template-rules";
import { LOCALES } from "../src/i18n/locales";
import { broadcastFailureCopy } from "../src/lib/broadcast-failure";
import { broadcastState } from "../src/lib/broadcasts";
import { composeNote } from "../src/lib/broadcast-draft";
import { listRefusalCopy } from "../src/lib/list-file";
import { phoneProblemDetail } from "../src/lib/phone-number";
import { checkList, slotsOf } from "../src/lib/recipient-list";
import { dstNote, scheduleFailureCopy, whenProblem } from "../src/lib/schedule-draft";
import { expiresPhrase, localTime } from "../src/lib/send-at";
import { broadcasts } from "../src/messages/broadcasts";
import { capabilities } from "../src/messages/capabilities";
import { scheduled } from "../src/messages/scheduled";

const context = { template: "promo (es)", sender: "+34 600 111 222", maxRunning: 3 };

describe("a number that may not send in bulk is refused in every language", () => {
  test.each(LOCALES)("broadcast and schedule refusals carry the capabilities line (%s)", (locale) => {
    const refusals = capabilities[locale].bulkRefusal;
    for (const code of ["send_not_verified", "send_blocked"] as const) {
      const broadcast = broadcastFailureCopy({ code, detail: null }, context, broadcasts[locale], refusals);
      expect(broadcast.title).toBe(`${refusals[code]} ${broadcasts[locale].failure.nothingSent}`);
      expect(broadcast.actions).toEqual(["numbers"]);
      const schedule = scheduleFailureCopy({ code, detail: null, phoneNumberId: "p1" }, "promo (es)", undefined, scheduled[locale], refusals);
      expect(schedule.detail).toBe(refusals[code]);
      expect(schedule.title).toBe(scheduled[locale].sheet.notScheduled);
    }
  });

  test("Spanish words the refusal as an instruction, not a bare error", () => {
    const refusals = capabilities.es.bulkRefusal;
    const copy = broadcastFailureCopy({ code: "send_not_verified", detail: null }, context, broadcasts.es, refusals);
    expect(copy.title).toBe("Prueba el envío primero: este número aún no ha entregado ningún mensaje. No se envió nada.");
  });
});

describe("broadcast readings follow the language", () => {
  test("a paused broadcast says what waits, in the language's own grouping", () => {
    const summary = { status: "running" as const, haltReason: null, counts: { queued: 12_345, sending: 0, sent: 0, failed: 0, unknown: 0, cancelled: 0 } };
    expect(broadcastState(summary, true, broadcasts.es)).toEqual({ label: "en pausa", reason: "12.345 en espera" });
    expect(broadcastState(summary, true, broadcasts.it)).toEqual({ label: "in pausa", reason: "12.345 in attesa" });
    expect(broadcastState(summary, true, broadcasts.pt)).toEqual({ label: "em pausa", reason: "12.345 aguardando" });
  });

  test("the compose note, the list refusals and the phone problems are translated", () => {
    const state = {
      blocked: null,
      noSender: false,
      hasTemplate: true,
      hasList: true,
      tooManyRows: 10_500,
      maxRecipients: 10_000,
      phoneMapped: true,
      unmapped: null,
      headerUploading: false,
      headerMissing: null,
      sendable: 1,
      total: 1,
      bytes: 0,
      pacePerMinute: 60,
    };
    expect(composeNote(state, broadcasts.es).blocker).toBe("Esta lista tiene 10.500 filas. Una difusión admite hasta 10.000: divídela en dos.");
    expect(listRefusalCopy({ kind: "empty" }, broadcasts.it)).toBe("La console non è riuscita a leggere nessuna riga.");
    expect(phoneProblemDetail("no_code", "600111222", "ES", broadcasts.es)).toBe("Sin prefijo de país, y no es un número válido de España");
    expect(phoneProblemDetail("no_code", "600111222", "ES", broadcasts.pt)).toBe("Sem código do país, e não é um número válido de Espanha");
  });

  test("a checked list gives each skipped row its reason in the active language", () => {
    const vars: TemplateVariables = { body: [{ key: "1", example: "Ana" }], buttons: [] };
    const table = { name: null, rows: [["+34 600 111 222"], ["+34 600 111 222"], ["abc"]], columns: 1 };
    const slots = slotsOf(vars, broadcasts.es);
    const mapping = { header: false, phone: 0, sources: { "body:1": { fixed: "Ana" } }, fallback: {}, country: null };
    const check = checkList(table, mapping, slots, null, broadcasts.es);
    expect(check.rows.map((row) => row.reason)).toEqual([null, "mismo número que la fila 1", "letras en el número"]);
  });
});

describe("scheduled readings follow the language", () => {
  const at = Date.UTC(2026, 10, 20, 8);

  test("the viewer's day is written the language's way, the clock stays 24-hour", () => {
    expect(localTime(at, "Europe/Madrid").day).toBe("Fri 20 Nov");
    expect(localTime(at, "Europe/Madrid", "short", "es").day.toLowerCase()).toContain("vie");
    expect(localTime(at, "Europe/Madrid", "short", "it").day.toLowerCase()).toContain("ven");
    expect(localTime(at, "Europe/Madrid", "short", "pt").day.toLowerCase()).toContain("sex");
    for (const locale of LOCALES) expect(localTime(at, "Europe/Madrid", "short", locale).clock).toBe("09:00");
  });

  test("the expiry, the time rules and the DST note use the language's words", () => {
    expect(expiresPhrase(at, at + 3_600_000, "Europe/Madrid", scheduled.es)).toBe("caduca a las 10:00");
    expect(whenProblem(null, Date.now(), scheduled.it)).toBe("Scegli un giorno e un'ora.");
    // 2026-03-29 02:30 does not exist in Madrid: clocks jump from 02:00 to 03:00.
    const skipped = new Date("2026-03-29T02:30").getTime();
    expect(dstNote({ day: "2026-03-29", time: "02:30" }, skipped, "Europe/Madrid", scheduled.es)).toContain("no existen");
  });
});
