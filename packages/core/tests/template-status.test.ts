import { describe, expect, it } from "bun:test";
import { parseTemplateStatusUpdates } from "@eccos/core/template-status";
import rejected from "./fixtures/meta/template_status-rejected.json";

const webhook = (value: unknown, field = "message_template_status_update") => ({
  object: "whatsapp_business_account",
  entry: [{ id: "102290129340398", time: 1751247548, changes: [{ value, field }] }],
});

describe("parseTemplateStatusUpdates", () => {
  it("reads Meta's rejected example, dropping the rejection prose", () => {
    expect(parseTemplateStatusUpdates(rejected.payload)).toEqual([
      {
        wabaId: "102290129340398",
        at: 1751247548000,
        templateId: "1689556908129835",
        name: "abandoned_cart",
        language: "en",
        status: "REJECTED",
        reason: "INVALID_FORMAT",
      },
    ]);
  });

  it("omits the reason Meta sends as null for a template pending deletion", () => {
    const [update] = parseTemplateStatusUpdates(
      webhook({
        event: "PENDING_DELETION",
        message_template_id: 806312974732579,
        message_template_name: "welcome_template",
        message_template_language: "en_US",
        reason: null,
        message_template_category: "MARKETING",
      }),
    );
    expect(update).toEqual({
      wabaId: "102290129340398",
      at: 1751247548000,
      templateId: "806312974732579",
      name: "welcome_template",
      language: "en_US",
      status: "PENDING_DELETION",
    });
  });

  it("skips other fields and changes missing what names the template", () => {
    const paused = { event: "PAUSED", message_template_id: 1, message_template_name: "x", message_template_language: "en" };
    expect(parseTemplateStatusUpdates(webhook(paused, "message_template_quality_update"))).toEqual([]);
    expect(parseTemplateStatusUpdates(webhook({ ...paused, message_template_name: "" }))).toEqual([]);
    expect(parseTemplateStatusUpdates(webhook({ ...paused, event: "paused" }))).toEqual([]);
    expect(parseTemplateStatusUpdates(webhook({ ...paused, message_template_id: "abc" }))).toEqual([]);
    expect(parseTemplateStatusUpdates(null)).toEqual([]);
  });
});
