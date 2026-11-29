import { describe, expect, test } from "bun:test";
import { disconnectedCopy, removeNumberCopy } from "../src/lib/provisioning-copy";

const phone = (id: string) => ({ phoneNumberId: id, displayPhoneNumber: `+34 600 ${id}` });

describe("removeNumberCopy", () => {
  test("says what stops, what is kept, that Meta keeps the number, and how to come back", () => {
    const lines = removeNumberCopy({ phones: [phone("1")] });
    expect(lines).toEqual([
      "Eccos stops receiving and sending messages for it, including scheduled sends and broadcasts.",
      "Conversations and media are kept. They show again if you connect this same account later.",
      "The number is not deleted in Meta: it stays in your WhatsApp Business account.",
      "To use it with Eccos again, connect it with Add number.",
    ]);
  });

  test("warns first when the account holds more numbers than the row pressed", () => {
    expect(removeNumberCopy({ phones: [phone("1"), phone("2")] })[0]).toBe(
      "This removes the whole WhatsApp Business account, with its 2 numbers.",
    );
  });
});

describe("disconnectedCopy", () => {
  test("names the reason Meta gave, then the two ways out", () => {
    expect(disconnectedCopy({ disconnection: { reason: "account_deleted", at: 1 } })).toBe(
      "Meta reports that this WhatsApp Business account was deleted. It no longer sends or receives through Eccos. Reconnect it if the account still exists in Meta, or remove it from this workspace.",
    );
    expect(disconnectedCopy({ disconnection: null })).toStartWith("Meta stopped letting Eccos use this account.");
  });
});
