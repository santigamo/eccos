import { describe, expect, test } from "bun:test";
import {
  BROADCAST_RECIPIENT_STATUSES,
  CONNECT_FAILURE_CODES,
  SCHEDULED_STATUSES,
  SEND_BLOCK_CODE_LIST,
} from "@eccos/gateway-contract/closed-lists";

/** Members and order are the contract: a change here changes the API's filters and the console's tabs. */
describe("the contract's closed lists", () => {
  test("broadcast recipient statuses", () => {
    expect([...BROADCAST_RECIPIENT_STATUSES]).toEqual(["queued", "sending", "sent", "failed", "unknown", "cancelled"]);
  });

  test("scheduled send statuses", () => {
    expect([...SCHEDULED_STATUSES]).toEqual(["pending", "sending", "sent", "failed", "unknown", "cancelled"]);
  });

  test("Meta codes that block sending", () => {
    expect([...SEND_BLOCK_CODE_LIST]).toEqual(["10", "2593184", "131042", "131031", "368"]);
  });

  test("connect failure codes", () => {
    expect([...CONNECT_FAILURE_CODES]).toEqual([
      "state",
      "denied",
      "owned",
      "no_waba",
      "subscription_required",
      "failed",
    ]);
  });
});
