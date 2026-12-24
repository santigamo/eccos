import { describe, expect, test } from "bun:test";
import { disconnectedCopy, removeNumberCopy } from "../src/lib/provisioning-copy";
import { en } from "../src/messages/numbers/en";
import { es } from "../src/messages/numbers/es";
import { it } from "../src/messages/numbers/it";
import { pt } from "../src/messages/numbers/pt";

const phone = (id: string) => ({ phoneNumberId: id, displayPhoneNumber: `+34 600 ${id}` });

describe("removeNumberCopy", () => {
  test("says what stops, what is kept, that Meta keeps the number, and how to come back", () => {
    const lines = removeNumberCopy({ phones: [phone("1")] });
    expect(lines).toEqual([
      "Eccos stops receiving and sending messages for it, including scheduled sends and broadcasts.",
      "Conversations and media are kept for 30 days, or less if your history window ends sooner, then deleted. They come back only if this workspace connects this same account again within those 30 days.",
      "The number is not deleted in Meta: it stays in your WhatsApp Business account.",
      "To use it with Eccos again, connect it with Add number.",
    ]);
  });

  test("in a relay-only workspace nothing is promised for 30 days, in any language", () => {
    for (const m of [en, es, it, pt]) {
      const usual = removeNumberCopy({ phones: [phone("1")] }, m);
      const relay = removeNumberCopy({ phones: [phone("1")] }, m, true);
      expect(relay).toHaveLength(usual.length);
      expect(relay.filter((line) => !usual.includes(line))).toEqual([relay[1]!]);
    }
    expect(removeNumberCopy({ phones: [phone("1")] }, en, true)[1]).toBe(
      "What Eccos keeps for this account, events not yet forwarded included, is deleted right away instead of after 30 days. It does not come back if you connect the account again.",
    );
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
      "Meta reports that this WhatsApp Business account was deleted. Eccos can no longer send from it; messages Meta still delivers keep arriving. Re-check if you think this is wrong, reconnect it if the account still exists in Meta, or remove it from this workspace.",
    );
    expect(disconnectedCopy({ disconnection: null })).toStartWith("Meta stopped letting Eccos use this account.");
  });
});
