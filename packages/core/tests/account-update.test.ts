import { describe, expect, it } from "bun:test";
import { parseAccountUpdates } from "@eccos/core/account-update";

// Payloads from Meta's account_update reference:
// https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/account_update
const webhook = (id: string, time: number, value: unknown, field = "account_update") => ({
  object: "whatsapp_business_account",
  entry: [{ id, time, changes: [{ value, field }] }],
});

describe("parseAccountUpdates", () => {
  it("reads ACCOUNT_DELETED from the entry id", () => {
    expect(parseAccountUpdates(webhook("102290129340398", 1743451903, { event: "ACCOUNT_DELETED" }))).toEqual([
      {
        wabaId: "102290129340398",
        partnerAppId: null,
        event: "ACCOUNT_DELETED",
        details: "",
        at: 1743451903000,
        action: { kind: "disconnect", reason: "account_deleted" },
      },
    ]);
  });

  it("names the WABA from waba_info on partner events, not the entry id", () => {
    const [removed] = parseAccountUpdates(
      webhook("2949482758682047", 1748477359, {
        event: "PARTNER_REMOVED",
        waba_info: { waba_id: "980198427658004", owner_business_id: "2329417887457253" },
        disconnection_info: { reason: "PRIMARY_INACTIVITY", initiated_by: "SYSTEM" },
      }),
    );
    expect(removed).toMatchObject({
      wabaId: "980198427658004",
      details: "disconnection_info.initiated_by=SYSTEM,disconnection_info.reason=PRIMARY_INACTIVITY",
      action: { kind: "disconnect", reason: "partner_removed" },
    });
    const [uninstalled] = parseAccountUpdates(
      webhook("2949482758682047", 1748477359, {
        event: "PARTNER_APP_UNINSTALLED",
        waba_info: { waba_id: "184943124712545", owner_business_id: "1", partner_app_id: "2" },
      }),
    );
    expect(uninstalled).toMatchObject({ partnerAppId: "2", action: { kind: "disconnect", reason: "app_uninstalled" } });
  });

  it("disconnects on a ban, reinstates on REINSTATE, and ignores a scheduled one", () => {
    const ban = (state: string) =>
      parseAccountUpdates(
        webhook("1", 1, { event: "DISABLED_UPDATE", ban_info: { waba_ban_state: state, waba_ban_date: "April 17, 2025" } }),
      )[0];
    expect(ban("DISABLE")?.action).toEqual({ kind: "disconnect", reason: "account_disabled" });
    expect(ban("REINSTATE")?.action).toEqual({ kind: "reinstate" });
    expect(ban("SCHEDULE_FOR_DISABLE")?.action).toBeNull();
    expect(ban("DISABLE")?.details).toBe("ban_info.waba_ban_date,ban_info.waba_ban_state=DISABLE");
  });

  it("keeps informational events with no action, and the undocumented actor/details shape without personal data", () => {
    const [violation] = parseAccountUpdates(
      webhook("1", 1, { event: "ACCOUNT_VIOLATION", violation_info: { violation_type: "ADULT" } }),
    );
    expect(violation).toMatchObject({ event: "ACCOUNT_VIOLATION", action: null, details: "violation_info.violation_type=ADULT" });
    const [seen] = parseAccountUpdates(
      webhook("555", 1700000000, {
        event: "PARTNER_ADDED",
        event_time: "2026-11-20T10:00:00+0000",
        actor: { id: "12345", name: "ANA LOPEZ", type: "USER" },
        details: { status: "FAILED", note: "Ana's phone +34600000000" },
      }),
    );
    expect(seen).toMatchObject({
      wabaId: "555",
      event: "PARTNER_ADDED",
      action: null,
      at: Date.parse("2026-11-20T10:00:00+0000"),
      details: "actor.id,actor.name,actor.type,details.note,details.status=FAILED,event_time",
    });
  });

  it("skips other fields and tolerates junk", () => {
    expect(parseAccountUpdates(webhook("1", 1, { messages: [] }, "messages"))).toEqual([]);
    expect(parseAccountUpdates(null)).toEqual([]);
    expect(parseAccountUpdates(webhook("1", 0, "nope"))[0]).toMatchObject({ event: "?", at: null, action: null });
  });
});
