import { isChatCallbackData } from "@chat-adapter/shared/callback-data";
import type { WhatsAppRawMessage, WhatsAppStatus } from "@chat-adapter/whatsapp";
import { isBsuid } from "@eccos/core/bsuid";
import type { MessageContent, WhatsAppCallbackEvent } from "@eccos/core/types";

type Inbound = WhatsAppRawMessage["message"];
export type IncomingEvent = Extract<WhatsAppCallbackEvent, { type: "reply" | "message" }>;
export type StatusEvent = Extract<WhatsAppCallbackEvent, { transportMessageId: string }>;

/** An Eccos `reply` or `message` event as the Cloud API message it came from; null for a type the adapter has no use for. */
export function toInbound(event: IncomingEvent): Pick<WhatsAppRawMessage, "contact" | "message"> | null {
  const content = event.type === "reply" ? replyContent(event) : messageContent(event);
  if (!content) return null;
  const phone = isBsuid(event.from) ? undefined : event.from;
  // Chat SDK's action names the message that holds the button, not the tap; eve finds the approval by it.
  const tapped = event.type === "reply" && event.payload !== undefined ? event.replyTo : undefined;
  const userId = event.fromUserId ?? (phone ? undefined : event.from);
  return {
    contact: event.profileName ? { profile: { name: event.profileName }, wa_id: phone, user_id: userId } : undefined,
    message: {
      id: tapped ?? event.messageId,
      timestamp: seconds(event.at),
      from: phone,
      from_user_id: userId,
      ...(event.replyTo ? { context: { id: event.replyTo } } : {}),
      ...content,
    },
  };
}

export function toStatus(event: StatusEvent): WhatsAppStatus {
  const failed = event.type === "failed" && (event.errorCode || event.errorMessage);
  return {
    id: event.transportMessageId,
    status: event.type,
    timestamp: seconds(event.at),
    ...(failed ? { errors: [{ code: Number(event.errorCode) || undefined, message: event.errorMessage }] } : {}),
  };
}

type Content = Pick<Inbound, "type"> & Partial<Inbound>;

/** Eccos reports every tapped button alike; a payload Chat SDK wrote is one of the bot's own cards, any other a template's quick reply. */
function replyContent({ payload, text }: Extract<IncomingEvent, { type: "reply" }>): Content {
  if (payload === undefined) return { type: "text", text: { body: text } };
  if (!isChatCallbackData(payload)) return { type: "button", button: { payload, text } };
  return { type: "interactive", interactive: { type: "button_reply", button_reply: { id: payload, title: text } } };
}

function messageContent({ messageType: type, media, location, reaction }: MessageContent): Content | null {
  switch (type) {
    case "image":
    case "video":
    case "audio":
    case "document":
    case "sticker": {
      if (!media) return null;
      const { id, mimeType = "application/octet-stream", sha256 = "", caption, filename } = media;
      return { type, [type]: { id, mime_type: mimeType, sha256, caption, filename } };
    }
    case "location":
      return location ? { type, location } : null;
    case "reaction":
      // Meta's empty emoji is a removed reaction; Eccos leaves the field out.
      return reaction ? { type, reaction: { message_id: reaction.messageId, emoji: reaction.emoji ?? "" } } : null;
    default:
      return null;
  }
}

const seconds = (ms: number) => String(Math.floor(ms / 1000));
