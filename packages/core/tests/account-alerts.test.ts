import { describe, expect, it } from "bun:test";
import { parseAccountAlerts } from "@eccos/core/account-alerts";
import example from "./fixtures/meta/account_alerts.json";

describe("parseAccountAlerts", () => {
  it("keeps ids and enums from Meta's example, never the description", () => {
    const alerts = parseAccountAlerts(example.payload);
    expect(alerts).toEqual([
      {
        wabaId: "102290129340398",
        entityType: "BUSINESS",
        entityId: "506914307656634",
        severity: "WARNING",
        status: "ACTIVE",
        type: "INCREASED_CAPABILITIES_ELIGIBILITY_DEFERRED",
      },
    ]);
    expect(JSON.stringify(alerts)).not.toContain("BUSINESS_PORTFOLIO_NAME");
  });

  it("turns a value that is not an enum into ?", () => {
    const payload = {
      entry: [
        {
          id: "1",
          changes: [{ field: "account_alerts", value: { entity_type: "Acme Ltd", alert_info: { alert_severity: "CRITICAL" } } }],
        },
      ],
    };
    expect(parseAccountAlerts(payload)).toEqual([
      { wabaId: "1", entityType: "?", entityId: null, severity: "CRITICAL", status: "?", type: "?" },
    ]);
  });
});
