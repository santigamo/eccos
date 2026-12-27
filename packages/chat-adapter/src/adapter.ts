import { NetworkError, ValidationError, verifyMetaSignature } from "@chat-adapter/shared";
import { WhatsAppAdapter, WhatsAppApiError, type WhatsAppAdapterConfig, type WhatsAppThreadId } from "@chat-adapter/whatsapp";
import type { WhatsAppCallbackEvent } from "@eccos/core/types";
import { ConsoleLogger, type Logger, NotImplementedError, type ThreadInfo, type WebhookOptions } from "chat";
import { type StatusEvent, toInbound, toStatus } from "./events";

/** A secret, or a function that returns it, called every time it is needed. */
export type EccosCredential = string | (() => string | Promise<string>);

export interface EccosAdapterConfig {
  /** An API key from the console's API keys page. Defaults to `ECCOS_API_KEY`. */
  apiKey?: EccosCredential;
  /** The WhatsApp Business account the number belongs to. Defaults to `ECCOS_WABA_ID`. */
  wabaId?: string;
  /** The number the bot answers on; events for any other number are ignored. Defaults to `ECCOS_PHONE_NUMBER_ID`. */
  phoneNumberId?: string;
  /** The signing secret saved on the console's Webhooks page. Defaults to `ECCOS_WEBHOOK_SECRET`. */
  webhookSecret?: EccosCredential;
  /** Your gateway's URL when you host Eccos yourself. Defaults to `ECCOS_API_URL`, then Eccos Cloud. */
  apiUrl?: string;
  userName?: string;
  logger?: Logger;
  /** Called with every delivery status. A send Meta accepts can still fail later, and only this says so. */
  onStatus?: WhatsAppAdapterConfig["onStatus"];
}

type ResolvedConfig = EccosAdapterConfig &
  Required<Pick<EccosAdapterConfig, "apiKey" | "wabaId" | "phoneNumberId" | "webhookSecret" | "apiUrl">>;

const PREFIX = "eccos:";
/** How long a customer's message can be answered: Meta's 24-hour window. */
const WINDOW_MS = 24 * 3_600_000;
/** Eccos fetches a file from Meta in the background, usually within seconds of its event. */
const MEDIA_RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000];

/** The official WhatsApp adapter with Eccos, instead of Meta, on the other end. */
export class EccosAdapter extends WhatsAppAdapter {
  // Chat SDK finds an adapter by its thread ids' prefix. The base class types its name as a literal.
  override readonly name = "eccos" as string as "whatsapp";
  private readonly config: ResolvedConfig;

  constructor(config: ResolvedConfig) {
    super({
      phoneNumberId: config.phoneNumberId,
      userName: config.userName ?? "eccos-bot",
      logger: config.logger ?? new ConsoleLogger("info").child("eccos"),
      onStatus: config.onStatus,
      // Meta's credentials: Eccos holds them, and every method that reads them is overridden.
      accessToken: "",
      appSecret: "",
      verifyToken: "",
    });
    this.config = config;
  }

  override async handleWebhook(request: Request, options?: WebhookOptions): Promise<Response> {
    const body = await request.text();
    const secret = await resolveCredential(this.config.webhookSecret, "webhookSecret");
    // Eccos signs as Meta does: `sha256=` and the hex HMAC-SHA256 of the raw body.
    if (!verifyMetaSignature(body, request.headers.get("x-eccos-signature"), secret)) {
      return new Response("Invalid signature", { status: 401 });
    }
    const { wabaId, events } = JSON.parse(body) as { wabaId: string; events: WhatsAppCallbackEvent[] };
    // One Eccos webhook serves every number of the workspace; this bot answers on its own only.
    const own = wabaId === this.config.wabaId ? events.filter((e) => e.phoneNumberId === this.phoneNumberId) : [];
    const statuses: StatusEvent[] = [];
    for (const event of own) {
      if ("transportMessageId" in event) statuses.push(event);
      else if (event.type === "reply" || event.type === "message") await this.receive(event, options);
    }
    if (statuses.length > 0) {
      const reported = this.reportStatuses(statuses);
      options?.waitUntil?.(reported);
    }
    return new Response("ok");
  }

  private async receive(event: Parameters<typeof toInbound>[0], options?: WebhookOptions): Promise<void> {
    try {
      const inbound = toInbound(event);
      if (!inbound) {
        this.logger.debug("Unsupported message type, ignoring", { messageId: event.messageId });
        return;
      }
      const { message, contact } = inbound;
      const identity = await this.resolve(message, contact, this.phoneNumberId);
      if (identity && message.type !== "reaction") {
        await this.rememberLatest({ phoneNumberId: this.phoneNumberId, userWaId: identity.userId }, event.messageId);
      }
      this.handleInboundMessage(message, contact, this.phoneNumberId, options, identity ?? undefined);
    } catch (error) {
      // The rest of the batch still counts, and a retry would fail on this event again.
      this.logger.error("Failed to handle inbound message", { messageId: event.messageId, error });
    }
  }

  /** The message typing shows on. Chat SDK's own history leaves out button taps. */
  private async rememberLatest(thread: WhatsAppThreadId, messageId: string): Promise<void> {
    try {
      await this.chat?.getState().set(latestKey(this.encodeThreadId(thread)), messageId, WINDOW_MS);
    } catch (error) {
      this.logger.warn("Failed to remember the latest message", { messageId, error });
    }
  }

  /** Shows typing until the bot answers or 25 seconds pass, and marks the customer's latest message as read. */
  override async startTyping(threadId: string): Promise<void> {
    const { phoneNumberId } = this.decodeOutboundThreadId(threadId);
    const messageId = await this.chat?.getState().get<string>(latestKey(threadId));
    if (!messageId) return;
    await this.graphApiRequest(`/${phoneNumberId}/messages`, {
      messaging_product: "whatsapp",
      status: "read",
      message_id: messageId,
      typing_indicator: { type: "text" },
    });
  }

  override async editMessage(): Promise<never> {
    throw new NotImplementedError("WhatsApp cannot edit a sent message", "editMessage");
  }

  private async reportStatuses(statuses: StatusEvent[]): Promise<void> {
    for (const event of statuses) await this.handleStatus(toStatus(event), { phoneNumberId: this.phoneNumberId });
  }

  protected override async graphApiRequest<T = unknown>(path: string, body: unknown): Promise<T> {
    const response = await this.request(`/phones${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as T;
  }

  override async downloadMedia(mediaId: string): Promise<Buffer> {
    // A relay-only WABA with several numbers requires the number.
    const path = `/media/${encodeURIComponent(mediaId)}?phone_number_id=${encodeURIComponent(this.phoneNumberId)}`;
    for (const delay of MEDIA_RETRY_MS) {
      try {
        return await this.readMedia(path);
      } catch (error) {
        if (!(error instanceof WhatsAppApiError && error.status === 409)) throw error;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    return this.readMedia(path);
  }

  private async readMedia(path: string): Promise<Buffer> {
    return Buffer.from(await (await this.request(path)).arrayBuffer());
  }

  protected override async uploadMedia(): Promise<string> {
    throw new ValidationError("eccos", "Eccos cannot upload files: send media as an attachment with a public https url");
  }

  /** Calls the WABA's API; an answer other than 2xx throws, with Meta's error when Meta refused. */
  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const url = `${this.config.apiUrl.replace(/\/+$/, "")}/v1/wabas/${encodeURIComponent(this.config.wabaId)}${path}`;
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${await resolveCredential(this.config.apiKey, "apiKey")}`);
    let response: Response;
    try {
      response = await fetch(url, { ...init, headers });
    } catch (error) {
      throw new NetworkError("eccos", "Eccos API request failed", error instanceof Error ? error : undefined);
    }
    if (response.ok) return response;
    throw new WhatsAppApiError("Eccos API error", response.status, metaError(await response.text()));
  }

  override encodeThreadId({ phoneNumberId, userWaId }: WhatsAppThreadId): string {
    return `${PREFIX}${phoneNumberId}:${userWaId}`;
  }

  override decodeThreadId(threadId: string): WhatsAppThreadId {
    const [phoneNumberId, userWaId, ...rest] = threadId.startsWith(PREFIX) ? threadId.slice(PREFIX.length).split(":") : [];
    if (!phoneNumberId || !userWaId || rest.length > 0) {
      throw new ValidationError("eccos", `Invalid Eccos thread ID: ${threadId}`);
    }
    return { phoneNumberId, userWaId };
  }

  override async fetchThread(threadId: string): Promise<ThreadInfo> {
    return { ...(await super.fetchThread(threadId)), channelId: this.channelIdFromThreadId(threadId) };
  }
}

export function createEccosAdapter(config: EccosAdapterConfig = {}): EccosAdapter {
  return new EccosAdapter({
    ...config,
    apiKey: required("apiKey", config.apiKey, "ECCOS_API_KEY"),
    wabaId: required("wabaId", config.wabaId, "ECCOS_WABA_ID"),
    phoneNumberId: required("phoneNumberId", config.phoneNumberId, "ECCOS_PHONE_NUMBER_ID"),
    webhookSecret: required("webhookSecret", config.webhookSecret, "ECCOS_WEBHOOK_SECRET"),
    apiUrl: config.apiUrl ?? process.env.ECCOS_API_URL ?? "https://api.eccos.chat",
  });
}

const latestKey = (threadId: string) => `${threadId}:latest`;

function required<T>(field: string, value: T | undefined, variable: string): T | string {
  const found = value || process.env[variable];
  if (!found) throw new ValidationError("eccos", `${field} is required. Set ${variable} or provide it in config.`);
  return found;
}

/** Never empty: anyone can sign a webhook with an empty secret. */
async function resolveCredential(credential: EccosCredential, field: string): Promise<string> {
  const value = typeof credential === "function" ? await credential() : credential;
  if (!value) throw new ValidationError("eccos", `${field} resolved to an empty value`);
  return value;
}

/** Meta's error envelope out of Eccos's `{ ok: false, error }`; the body as it came when Eccos itself refused. */
function metaError(body: string): string {
  try {
    const { error } = JSON.parse(body) as { error?: unknown };
    return error && typeof error === "object" ? JSON.stringify(error) : body;
  } catch {
    return body;
  }
}
