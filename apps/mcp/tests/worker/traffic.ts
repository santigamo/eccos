import type { DeliveryRecord, InboundRow, OutboundRow } from "@eccos/gateway-contract";
import type { AccountFixture } from "../stubs/gateway";
import { accountResources, activeWaba } from "./helpers";

/** Planted in every content field (text, captions, media links, parameters, payloads); no result may carry it. */
export const CONTENT = "SECRET-CONTENT";

export const T0 = Date.UTC(2026, 11, 1, 9);
const at = (minutes: number) => T0 + minutes * 60_000;

const event = (value: Record<string, unknown>) => JSON.stringify(value);
const batch = (...events: Record<string, unknown>[]) => JSON.stringify({ events });

const INBOUND: InboundRow[] = [
  {
    id: 1,
    type: "message",
    transport_message_id: null,
    message_id: "wamid.IN1",
    phone_number_id: "111",
    payload: event({
      type: "message",
      from: "34600111222",
      messageId: "wamid.IN1",
      at: at(1),
      phoneNumberId: "111",
      profileName: `${CONTENT} Ana`,
      kind: "image",
      caption: CONTENT,
      media: { id: "m1", url: `https://${CONTENT}.example/img.jpg` },
    }),
    received_at: at(1),
    delivery_id: 10,
    delivery_status: "delivered",
    delivery_attempts: 1,
  },
  {
    id: 2,
    type: "delivered",
    transport_message_id: "wamid.OUT1",
    message_id: null,
    phone_number_id: "111",
    payload: event({ type: "delivered", transportMessageId: "wamid.OUT1", at: at(2), phoneNumberId: "111" }),
    received_at: at(2),
    delivery_id: 11,
    delivery_status: "failed",
    delivery_attempts: 6,
    outbound_id: 1,
    outbound_request: event({ type: "template", template: { name: "order_update", components: [{ parameters: [{ text: CONTENT }] }] } }),
  },
  {
    id: 3,
    type: "failed",
    transport_message_id: "wamid.OUT3",
    message_id: null,
    phone_number_id: "111",
    // The parser keeps Meta's error_data.details, which can echo what was sent.
    payload: event({ type: "failed", transportMessageId: "wamid.OUT3", at: at(3), errorCode: "131047", errorMessage: `Message failed: ${CONTENT}` }),
    received_at: at(3),
    delivery_id: 12,
    delivery_status: "pending",
    delivery_attempts: 2,
  },
  {
    id: 4,
    type: "reply",
    transport_message_id: null,
    message_id: "wamid.IN4",
    phone_number_id: "111",
    payload: event({ type: "reply", from: "34600999888", messageId: "wamid.IN4", text: CONTENT, payload: CONTENT, replyTo: "wamid.OUT1", at: at(4) }),
    received_at: at(4),
    delivery_id: null,
    delivery_status: null,
  },
  {
    id: 5,
    type: "scheduled_failed",
    transport_message_id: null,
    message_id: null,
    phone_number_id: "111",
    payload: event({ type: "scheduled_failed", scheduleKey: "7", to: "34600555666", reason: "rejected", errorCode: "999001", errorMessage: CONTENT, at: at(5) }),
    received_at: at(5),
    delivery_id: null,
    delivery_status: null,
  },
];

const OUTBOUND: OutboundRow[] = [
  {
    id: 1,
    transport_message_id: "wamid.OUT1",
    recipient: "34600111222",
    phone_number_id: "111",
    request: event({
      messaging_product: "whatsapp",
      to: "34600111222",
      type: "template",
      template: { name: "order_update", language: { code: "en_US" }, components: [{ type: "body", parameters: [{ type: "text", text: CONTENT }] }] },
    }),
    status: "sent",
    error: null,
    created_at: at(1),
    trail: [
      { type: "sent", at: at(1) + 1000, errorCode: null, deliveryStatus: "delivered", deliveryAttempts: 1 },
      { type: "delivered", at: at(2), errorCode: null, deliveryStatus: "failed", deliveryAttempts: 6 },
    ],
  },
  {
    id: 2,
    transport_message_id: null,
    recipient: "34600333444",
    phone_number_id: "111",
    request: event({ messaging_product: "whatsapp", to: "34600333444", type: "text", text: { body: CONTENT } }),
    status: "failed",
    error: event({ error: { code: 131030, message: `(#131030) ${CONTENT}`, error_data: { details: CONTENT } } }),
    created_at: at(2),
    trail: [],
  },
  {
    id: 3,
    transport_message_id: "wamid.OUT3",
    recipient: "34600111222",
    phone_number_id: "111",
    request: event({ messaging_product: "whatsapp", to: "34600111222", type: "image", image: { link: `https://${CONTENT}.example/x.jpg`, caption: CONTENT } }),
    status: "sent",
    error: null,
    created_at: at(3),
    trail: [{ type: "failed", at: at(3), errorCode: "131047", errorMessage: `Message failed: ${CONTENT}`, deliveryStatus: "pending", deliveryAttempts: 2 }],
  },
];

const DELIVERIES: DeliveryRecord[] = [
  { id: 10, phone_number_id: "111", status: "delivered", attempts: 1, last_error: null, next_attempt_at: at(1), created_at: at(1), finished_at: at(1) + 500, payload: batch({ type: "message", messageId: "wamid.IN1", caption: CONTENT }) },
  {
    id: 11,
    phone_number_id: "111",
    status: "failed",
    attempts: 6,
    last_error: "subscriber returned 500",
    next_attempt_at: at(30),
    created_at: at(2),
    finished_at: at(30),
    payload: batch({ type: "delivered", transportMessageId: "wamid.OUT1" }),
  },
  {
    id: 12,
    phone_number_id: "111",
    status: "pending",
    attempts: 2,
    last_error: "The operation was aborted due to timeout",
    next_attempt_at: at(40),
    created_at: at(3),
    finished_at: null,
    payload: batch({ type: "failed", transportMessageId: "wamid.OUT3", errorMessage: "Re-engagement message" }),
  },
  { id: 13, phone_number_id: "111", status: "failed", attempts: 6, last_error: "fetch failed", next_attempt_at: at(50), created_at: at(4), finished_at: at(50), payload: "" },
  {
    id: 14,
    phone_number_id: "111",
    status: "held",
    attempts: 0,
    last_error: null,
    next_attempt_at: at(5),
    created_at: at(5),
    finished_at: null,
    payload: batch({ type: "message", messageId: "wamid.IN5", text: CONTENT }, { type: "reply", messageId: "wamid.IN6", text: CONTENT }),
  },
];

/** One active WABA with stored traffic; a fresh copy each time, since retries change the rows. */
export function trafficFixture(accountId = "acct-a", wabaId = "waba-1"): AccountFixture {
  const copy = <T>(rows: T[]): T[] => structuredClone(rows);
  return {
    resources: accountResources(accountId, [activeWaba(wabaId, accountId, ["111"])]),
    inbound: { [wabaId]: copy(INBOUND) },
    outbound: { [wabaId]: copy(OUTBOUND) },
    deliveries: { [wabaId]: copy(DELIVERIES) },
  };
}

const RELAY_EVENT_FIELDS = ["type", "at", "transportMessageId", "messageId", "phoneNumberId", "errorCode"];

/** The same traffic as a relay-only workspace stores it (apps/gateway/src/relay-storage.ts). */
export function relayTrafficFixture(accountId = "acct-a", wabaId = "waba-1"): AccountFixture {
  const fixture = trafficFixture(accountId, wabaId);
  for (const row of fixture.inbound?.[wabaId] ?? []) {
    row.payload = event(Object.fromEntries(Object.entries(JSON.parse(row.payload)).filter(([field]) => RELAY_EVENT_FIELDS.includes(field))));
  }
  for (const row of fixture.outbound?.[wabaId] ?? []) {
    Object.assign(row, { recipient: "", request: "{}", error: row.error && event({ error: { code: JSON.parse(row.error).error.code } }) });
  }
  for (const row of fixture.deliveries?.[wabaId] ?? []) if (row.status === "delivered") row.payload = "";
  return { ...fixture, storageMode: "relay" };
}
