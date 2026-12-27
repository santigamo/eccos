import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { repeatRead } from "../src/repeat-read";

const failure = (flags: object) => Object.assign(new Error("lost"), flags);
const never = () => new Promise<string>(() => {});

let warn: ReturnType<typeof spyOn>;
beforeEach(() => {
  warn = spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

/** Runs one read whose tries behave as given, and counts them. */
async function run(...tries: Array<() => Promise<string>>) {
  let calls = 0;
  const result = await repeatRead("aRead", () => tries[calls++]!(), 20).catch((error: Error) => error);
  return { calls, result };
}

test("an answer in time is read once", async () => {
  expect(await run(async () => "ok")).toEqual({ calls: 1, result: "ok" });
  expect(warn).not.toHaveBeenCalled();
});

test("a read that hangs or loses its connection is tried once more, and says so", async () => {
  expect(await run(never, async () => "ok")).toEqual({ calls: 2, result: "ok" });
  expect(await run(() => Promise.reject(failure({ retryable: true })), async () => "ok")).toEqual({ calls: 2, result: "ok" });
  expect(warn.mock.calls.map(([line]: string[]) => JSON.parse(line!))).toEqual([
    { level: "warn", event: "object_read_repeated", read: "aRead", reason: "hung" },
    { level: "warn", event: "object_read_repeated", read: "aRead", reason: "retryable" },
  ]);
});

test("the second try may take longer than the limit", async () => {
  expect(await run(never, () => Bun.sleep(60).then(() => "slow"))).toEqual({ calls: 2, result: "slow" });
});

test("a first call that was only slow still answers, even when the second fails", async () => {
  const slow = () => Bun.sleep(40).then(() => "first");
  expect(await run(slow, never)).toEqual({ calls: 2, result: "first" });
  expect(await run(slow, () => Promise.reject(failure({ overloaded: true })))).toEqual({ calls: 2, result: "first" });
});

test("when both calls fail, the caller gets the second error", async () => {
  const lost = failure({ retryable: true });
  const late = () => Bun.sleep(40).then(() => Promise.reject(failure({})));
  expect(await run(late, () => Promise.reject(lost))).toEqual({ calls: 2, result: lost as never });
});

test("the object's own error and an overloaded object are not tried again", async () => {
  for (const error of [failure({ remote: true }), failure({ retryable: true, overloaded: true })]) {
    expect(await run(() => Promise.reject(error))).toEqual({ calls: 1, result: error as never });
  }
});
