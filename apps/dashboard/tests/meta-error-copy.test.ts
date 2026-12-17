import { describe, expect, test } from "bun:test";
import { metaErrorCopy, metaReason, outboundErrorReading, WINDOW_CLOSED_CODE } from "../src/lib/failure";
import { es } from "../src/messages/errors/es";
import { en } from "../src/messages/errors/en";

const KNOWN = [
  "131047", "131026", "131049", "131050", "131051", "131053", "131056", "130429",
  "131005", "131042", "131031", "368", "132000", "132001", "132015", "132016",
];

describe("metaErrorCopy", () => {
  test("the closed window says to send a template", () => {
    const copy = metaErrorCopy(WINDOW_CLOSED_CODE);
    expect(copy.title).toBe("Outside the 24-hour window");
    expect(copy.detail).toContain("approved template");
  });

  test("a known code reads in the console's words, not Meta's", () => {
    expect(metaErrorCopy("131026", "Message undeliverable").title).toBe("Recipient cannot receive messages");
    expect(metaErrorCopy("131049").detail).toContain("trying again later");
  });

  // Reconnecting does not fix it and spends the number's once-only coexistence syncs.
  test("access denied sends the customer to support, not to reconnect", () => {
    const { detail, action } = metaErrorCopy("131005");
    expect(detail).toContain("contact Eccos support");
    expect(detail).not.toMatch(/reconnect|connect the number/i);
    expect(action?.to).toBe("support");
  });

  test("an unknown code falls back to Meta's sentence, and never claims Meta gave no reason", () => {
    expect(metaErrorCopy("999999", "Something odd")).toEqual({
      title: en.meta.unknown.title,
      detail: "Something odd",
      action: en.meta.unknown.action,
    });
    expect(metaErrorCopy("999999").detail).toBe(en.meta.unknown.noDescription);
    expect(metaErrorCopy(null).detail).toBe(en.meta.unknown.noReason);
    expect(metaErrorCopy(null, "Timeout").detail).toBe("Timeout");
  });

  test("every known code has its own title, and no copy uses a dash", () => {
    const titles = new Set<string>();
    for (const code of KNOWN) {
      const copy = metaErrorCopy(code);
      expect(copy.title, code).not.toBe(en.meta.unknown.title);
      expect(`${copy.title} ${copy.detail}`, code).not.toMatch(/[—–]/);
      titles.add(copy.title);
    }
    expect(titles.size).toBe(KNOWN.length);
  });
});

describe("outboundErrorReading", () => {
  test("nothing stored and nothing failed reads as empty", () => {
    expect(outboundErrorReading(null, undefined)).toBeNull();
  });

  test("a send that never reached Meta keeps its own words, not 'Meta error'", () => {
    expect(outboundErrorReading(JSON.stringify("fetch failed"), undefined)).toEqual({
      code: null,
      title: null,
      detail: "fetch failed",
      reason: "fetch failed",
    });
  });

  test("a refused send with a code reads in the console's words", () => {
    const raw = JSON.stringify({ error: { code: 131047, message: "Re-engagement message" } });
    expect(outboundErrorReading(raw, undefined)?.title).toBe("Outside the 24-hour window");
  });

  test("an accepted send that failed later reads from the trail's code", () => {
    expect(outboundErrorReading(null, { errorCode: "131047" })?.title).toBe("Outside the 24-hour window");
    expect(outboundErrorReading(null, { errorCode: null })?.detail).toBe(en.meta.unknown.noReason);
  });
});

describe("metaReason, the failure a log row shows", () => {
  test("a code the console knows reads as its title, in the reader's language", () => {
    expect(metaReason("131026", "Message Undeliverable.")).toBe("Recipient cannot receive messages");
    expect(metaReason("131026", null, es.meta)).toBe("El destinatario no puede recibir mensajes");
  });

  test("a code it does not know keeps Meta's sentence rather than a generic line", () => {
    expect(metaReason("131030", "Recipient phone number not in allowed list")).toBe(
      "Recipient phone number not in allowed list",
    );
    expect(metaReason(null, "Something Meta said")).toBe("Something Meta said");
    expect(metaReason("131030", null)).toBe(en.meta.unknown.title);
    expect(metaReason("131030", "  ")).toBe(en.meta.unknown.title);
  });

  test("the Messages error cell reads the same reason", () => {
    const raw = JSON.stringify({ error: { code: 131030, message: "Recipient phone number not in allowed list" } });
    expect(outboundErrorReading(raw, undefined)?.reason).toBe("Recipient phone number not in allowed list");
    expect(outboundErrorReading(null, { errorCode: "131026" })?.reason).toBe("Recipient cannot receive messages");
    const later = { errorCode: "131030", errorMessage: "Recipient phone number not in allowed list" };
    expect(outboundErrorReading(null, later)?.reason).toBe("Recipient phone number not in allowed list");
  });
});
