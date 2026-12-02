import { describe, expect, it } from "bun:test";
import { type UsageWeek, usageProfile } from "../src/usage-facts";

const quiet: UsageWeek = { sent: {}, failedSends: 0, customerMessages: 0, appEchoes: 0, deliveredForwards: 0, failedForwards: 0 };
const forwarding: UsageWeek = { ...quiet, deliveredForwards: 3 };
const replying: UsageWeek = { ...quiet, sent: { console_reply: 3 } };
const profile = (weeks: UsageWeek[]) => usageProfile({ webhookConfigured: true, weeks });

describe("usageProfile", () => {
  it("takes two of four weeks to call a habit", () => {
    expect(profile([forwarding, quiet, quiet, quiet])).toBe("none");
    expect(profile([forwarding, quiet, forwarding, quiet])).toBe("gateway");
    expect(profile([replying, replying, quiet, quiet])).toBe("workspace");
    expect(profile([{ ...forwarding, ...replying, deliveredForwards: 1 }, { ...forwarding, sent: { console_reply: 5 } }, quiet, quiet])).toBe(
      "both",
    );
  });

  it("counts API sends from five a week and any broadcast or scheduled send", () => {
    expect(profile([{ ...quiet, sent: { api: 4 } }, { ...quiet, sent: { api: 4 } }, quiet, quiet])).toBe("none");
    expect(profile([{ ...quiet, sent: { api: 5 } }, { ...quiet, sent: { api: 9 } }, quiet, quiet])).toBe("gateway");
    expect(profile([{ ...quiet, sent: { broadcast: 1 } }, { ...quiet, sent: { scheduled: 1 } }, quiet, quiet])).toBe("workspace");
  });

  it("does not count console tests or two replies as workspace use", () => {
    const testing: UsageWeek = { ...quiet, sent: { console_test: 10, console_reply: 2 } };
    expect(profile([testing, testing, testing, testing])).toBe("none");
  });
});
