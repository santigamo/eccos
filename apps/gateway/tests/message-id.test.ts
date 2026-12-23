import { expect, test } from "bun:test";
import { numberInMessageId } from "../src/message-id";

const id = (bytes: string) => `wamid.${btoa(bytes)}`;

test("reads the number Meta encodes in a message id", () => {
  expect(numberInMessageId(id("\x1c\x18\x0b34600000001\x15\x02\x00\x12\x18\x04ABCD\x00"))).toBe("34600000001");
  expect(numberInMessageId(id("\x1c\x18\x0d5491100000001\x15\x02\x00"))).toBe("5491100000001");
});

test("an id built any other way names nobody", () => {
  for (const other of [null, "", "wamid.A1", "wamid.%%%", id("\x1c\x18\x0b34600"), id("\x1c\x18\x0b3460000000A"), id("\x1c\x19\x0b34600000001"), id("34600000001")]) {
    expect(numberInMessageId(other)).toBeNull();
  }
});
