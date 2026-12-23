import { expect, test } from "bun:test";
import { numberInMessageId } from "../src/message-id";

const id = (number: string, end = "\x15\x02\x00\x12\x18\x04ABCD\x00", length = number.length) =>
  `wamid.${btoa(`\x1c\x18${String.fromCharCode(length)}${number}${end}`)}`;

test("reads the number Meta encodes in a message id", () => {
  expect(numberInMessageId(id("34600000001"))).toBe("34600000001");
  expect(numberInMessageId(id("5491100000001"))).toBe("5491100000001");
  const tail = id("34600000001", "\x15\x02\x00\xfb\xff\xfe");
  expect(tail).toMatch(/[+/]/);
  expect(numberInMessageId(tail.replace(/\+/g, "-").replace(/\//g, "_"))).toBe("34600000001");
});

test.each([
  ["no id", null],
  ["another shape", "wamid.A1"],
  ["not base64", "wamid.%%%"],
  ["cut inside the number", id("34600", "", 11)],
  ["cut after the number", id("34600000001", "")],
  ["not digits", id("3460000000A")],
  ["a group or an account without a phone", id("34600000001", "\x15\x04\x00")],
  ["longer than a phone number", id("120363000000000001")],
  ["a length of 128 or more", id("3".repeat(130))],
])("names nobody: %s", (_name, other) => {
  expect(numberInMessageId(other)).toBeNull();
});
