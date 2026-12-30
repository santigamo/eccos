import { beforeEach, expect, it } from "vitest";
import { grantToken, makeActor, postMcp, resetStubs, toolsList } from "./helpers";

beforeEach(resetStubs);

/** The tools that share the delivery status and direction lists, as listed: compared as JSON text, so key and enum order count. */
const PINNED = [
  {
    name: "deliveries_list",
    description: "Lists one WABA's forwards of events to the workspace's webhook, newest first: status, attempts, the last HTTP status or error, times and the event types carried. Metadata only: no payloads. Useful to see why events do not reach the webhook.",
    inputSchema: {
      type: "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      properties: {
        wabaId: {
          description: "The WABA id from numbers_list. Omit it when the workspace has exactly one.",
          type: "string",
          minLength: 1,
          maxLength: 64,
        },
        status: { type: "string", enum: ["pending", "delivered", "failed", "held"] },
        cursor: { description: "nextCursor from the previous page.", type: "string", pattern: "^\\d{1,15}$" },
        limit: { default: 20, type: "integer", minimum: 1, maximum: 50 },
      },
    },
    outputSchema: {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        wabaId: { type: "string" },
        deliveries: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "number" },
              phoneNumberId: { type: ["string", "null"] },
              status: {
                type: "string",
                enum: ["pending", "delivered", "failed", "held"],
                description: "held: kept while the workspace is paused for billing.",
              },
              attempts: { type: "number" },
              lastHttpStatus: { description: "The webhook's answer on the last failed attempt.", type: ["number", "null"] },
              error: { anyOf: [{ type: "string", enum: ["http_error", "timeout", "unreachable"] }, { type: "null" }] },
              createdAt: { type: "string" },
              finishedAt: { type: ["string", "null"] },
              nextAttemptAt: { type: ["string", "null"] },
              events: {
                type: "object",
                propertyNames: { type: "string" },
                additionalProperties: { type: "number" },
                description: "Count by event type; empty when Eccos no longer keeps them: expired, erased or relay-only.",
              },
              retryable: { type: "boolean", description: "True for a failed forward whose events Eccos still keeps." },
            },
            required: [
              "id",
              "phoneNumberId",
              "status",
              "attempts",
              "lastHttpStatus",
              "error",
              "createdAt",
              "finishedAt",
              "nextAttemptAt",
              "events",
              "retryable",
            ],
            additionalProperties: false,
          },
        },
        nextCursor: { type: ["string", "null"] },
        detail: { type: "string" },
        nextTool: { type: ["string", "null"] },
      },
      required: ["wabaId", "deliveries", "nextCursor", "detail", "nextTool"],
      additionalProperties: false,
    },
  },
  {
    name: "delivery_get",
    description: "Returns one forward of events to the webhook: status, attempts, the last HTTP status or error, times, and the wamids of the messages it carried. Metadata only: no payload.",
    inputSchema: {
      type: "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      properties: {
        wabaId: {
          description: "The WABA id from numbers_list. Omit it when the workspace has exactly one.",
          type: "string",
          minLength: 1,
          maxLength: 64,
        },
        deliveryId: { type: "integer", exclusiveMinimum: 0, maximum: 9007199254740991, description: "The id from deliveries_list." },
      },
      required: ["deliveryId"],
    },
    outputSchema: {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        wabaId: { type: "string" },
        delivery: {
          type: "object",
          properties: {
            id: { type: "number" },
            phoneNumberId: { type: ["string", "null"] },
            status: {
              type: "string",
              enum: ["pending", "delivered", "failed", "held"],
              description: "held: kept while the workspace is paused for billing.",
            },
            attempts: { type: "number" },
            lastHttpStatus: { description: "The webhook's answer on the last failed attempt.", type: ["number", "null"] },
            error: { anyOf: [{ type: "string", enum: ["http_error", "timeout", "unreachable"] }, { type: "null" }] },
            createdAt: { type: "string" },
            finishedAt: { type: ["string", "null"] },
            nextAttemptAt: { type: ["string", "null"] },
            events: {
              type: "object",
              propertyNames: { type: "string" },
              additionalProperties: { type: "number" },
              description: "Count by event type; empty when Eccos no longer keeps them: expired, erased or relay-only.",
            },
            retryable: { type: "boolean", description: "True for a failed forward whose events Eccos still keeps." },
            messageIds: { type: "array", items: { type: "string" } },
          },
          required: [
            "id",
            "phoneNumberId",
            "status",
            "attempts",
            "lastHttpStatus",
            "error",
            "createdAt",
            "finishedAt",
            "nextAttemptAt",
            "events",
            "retryable",
            "messageIds",
          ],
          additionalProperties: false,
        },
        detail: { type: "string" },
        nextTool: { type: ["string", "null"] },
      },
      required: ["wabaId", "delivery", "detail", "nextTool"],
      additionalProperties: false,
    },
  },
  {
    name: "messages_list",
    description: "Lists one WABA's inbound events or outbound sends, newest first: type, wamid, the customer's number, Meta's status trail and errors, and for inbound events the forward to the webhook. Metadata only: no message text, media or payloads. Direction outbound with a messageId follows the delivery of one send.",
    inputSchema: {
      type: "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      properties: {
        wabaId: {
          description: "The WABA id from numbers_list. Omit it when the workspace has exactly one.",
          type: "string",
          minLength: 1,
          maxLength: 64,
        },
        direction: { type: "string", enum: ["inbound", "outbound"] },
        messageId: { description: "One wamid.", type: "string", minLength: 1, maxLength: 200 },
        status: {
          description: "Outbound: sent or failed. Inbound: the forward's pending, delivered, failed or held.",
          type: "string",
          enum: ["sent", "failed", "pending", "delivered", "held"],
        },
        type: {
          description: "Inbound: message, reply, delivered, failed... Outbound: template, text...",
          type: "string",
          minLength: 1,
          maxLength: 40,
        },
        phoneNumberId: { type: "string", minLength: 1, maxLength: 64 },
        contact: { description: "The customer's number or BSUID.", type: "string", minLength: 1, maxLength: 160 },
        since: { type: "string", maxLength: 40, description: "ISO 8601; a time needs Z or an offset." },
        until: { type: "string", maxLength: 40, description: "ISO 8601; a time needs Z or an offset." },
        cursor: { description: "nextCursor from the previous page.", type: "string", pattern: "^\\d{1,15}$" },
        limit: { default: 20, type: "integer", minimum: 1, maximum: 50 },
      },
      required: ["direction"],
    },
    outputSchema: {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        wabaId: { type: "string" },
        messages: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "number" },
              direction: { type: "string", enum: ["inbound", "outbound"] },
              type: { type: "string" },
              messageId: {
                description: "The wamid; on an inbound sent/delivered/read/failed event, the send's it is about.",
                type: ["string", "null"],
              },
              phoneNumberId: { type: ["string", "null"] },
              contact: { description: "The customer's number or BSUID.", type: ["string", "null"] },
              at: { type: "string", description: "When Eccos stored it." },
              status: { description: "Outbound: sent or failed, Meta's answer to the send.", type: ["string", "null"] },
              errorCode: { type: ["string", "null"] },
              errorTitle: { description: "Meta's title for errorCode, when known.", type: ["string", "null"] },
              template: { type: ["string", "null"] },
              trail: {
                anyOf: [
                  {
                    type: "array",
                    items: {
                      type: "object",
                      properties: { type: { type: "string" }, at: { type: "string" }, errorCode: { type: ["string", "null"] } },
                      required: ["type", "at", "errorCode"],
                      additionalProperties: false,
                    },
                  },
                  { type: "null" },
                ],
                description: "Outbound: Meta's receipts, oldest first.",
              },
              deliveryId: { description: "Inbound: the forward that carried it to the webhook.", type: ["number", "null"] },
              forwardStatus: { type: ["string", "null"] },
            },
            required: [
              "id",
              "direction",
              "type",
              "messageId",
              "phoneNumberId",
              "contact",
              "at",
              "status",
              "errorCode",
              "errorTitle",
              "template",
              "trail",
              "deliveryId",
              "forwardStatus",
            ],
            additionalProperties: false,
          },
        },
        nextCursor: { type: ["string", "null"] },
        detail: { type: "string" },
        nextTool: { type: ["string", "null"] },
      },
      required: ["wabaId", "messages", "nextCursor", "detail", "nextTool"],
      additionalProperties: false,
    },
  },
];

/** The response as the server sent it: the SDK client reorders a schema's keys. */
it.each(PINNED)("lists $name byte for byte", async (pinned) => {
  const response = await postMcp(toolsList(), { token: await grantToken(makeActor()) });
  const { result } = (await response.json()) as { result: { tools: Record<string, unknown>[] } };

  const { name, description, inputSchema, outputSchema } = result.tools.find((tool) => tool.name === pinned.name) ?? {};
  expect(JSON.stringify({ name, description, inputSchema, outputSchema }, null, 2)).toBe(JSON.stringify(pinned, null, 2));
});
