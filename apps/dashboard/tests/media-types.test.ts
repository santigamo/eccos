import { describe, expect, test } from "bun:test";
import { MEDIA_TYPES, parseMetaWebhook } from "@eccos/core/parser";
import { mediaIdOf } from "../src/lib/conversations";
import { requestReading } from "../src/lib/logs";
import type { MessageRecord } from "../src/server/gateway";

/**
 * Core's `MEDIA_TYPES` is the one list of media message types: the parser, the
 * conversation inbox and the outbound log each read every one of them as media.
 */

function parsed(type: string) {
  const message = { from: "15550100001", id: "wamid.M", timestamp: "1700000000", type, [type]: { id: "media-1" } };
  return parseMetaWebhook({
    object: "whatsapp_business_account",
    entry: [{ id: "WABA_ID", changes: [{ field: "messages", value: { messages: [message] } }] }],
  });
}

function stored(type: string): MessageRecord {
  return {
    id: "in-1",
    waId: "15550100001",
    direction: "in",
    origin: "live",
    type,
    text: null,
    content: JSON.stringify({ media: { id: "media-1" } }),
    at: 1_700_000_000_000,
    status: null,
    error: null,
    targetId: null,
    phoneNumberId: "phone-a",
  };
}

const request = (type: string) => JSON.stringify({ to: "15550100001", type, [type]: { id: "media-1" } });

describe("media message types", () => {
  test.each([...MEDIA_TYPES])("%s is read as media by the parser and the console", (type) => {
    expect(parsed(type)).toMatchObject([{ messageType: type, media: { id: "media-1" } }]);
    expect(mediaIdOf(stored(type))).toBe("media-1");
    expect(requestReading(request(type))?.values.map(({ value }) => value)).toEqual(["media-1"]);
  });

  test("a type outside the list is read as media by none of them", () => {
    const [event] = parsed("hologram");
    expect(event).toMatchObject({ messageType: "hologram" });
    expect(event).not.toHaveProperty("media");
    expect(mediaIdOf(stored("hologram"))).toBeNull();
    expect(requestReading(request("hologram"))?.values).toEqual([]);
  });
});
