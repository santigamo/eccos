/**
 * Lightweight structured audit logging for sensitive dashboard mutations
 * (eccos-0x0.6, contract §4/§11 of the tenancy contract).
 *
 * Every sensitive action records who acted (userId, email), on which tenant
 * (organizationId, accountId), on what resource (wabaId, delivery id…), and
 * the outcome — WITHOUT logging tokens, message bodies, full phone numbers,
 * subscriber secrets, or API keys. Emitted to the Worker structured log where
 * the platform's observability pipeline (already enabled in wrangler.jsonc)
 * persists them.
 */

export type SensitiveAction =
  /**
   * A forwarding target written: the account's (`scope: "account"`) or one number's own
   * (`scope: "waba"`, with its wabaId). Never the URL or the secret: `resource` says
   * whether each was set, kept or removed.
   */
  | "subscriber_config_write"
  /** The workspace's notices turned on or off. Carries only `on` or `off`. */
  | "account_notices_write"
  | "account_history_write"
  | "resubscribe"
  | "connect_start"
  /** An Embedded Signup code exchanged through the JavaScript-SDK page. */
  | "connect_exchange"
  /**
   * One WABA attached from a Meta access token pasted into the console
   * (eccos-up9).
   *
   * NEVER carries the token — not the value, not a prefix of it, not its
   * length. It is a live credential a human typed into a browser, and an audit
   * log is neither retention-expired nor erasable, so anything derived from it
   * written here would be unremovable and would narrow the search space for
   * anyone who read the log. The record carries the wabaId (the one attached,
   * or the one the operator named when the attempt was refused), how many
   * phones were connected, and the closed failure code — which is the whole of
   * what an operator or an incident review needs from this action.
   */
  | "connect_token"
  /**
   * One Embedded Signup session-logging event (Meta's `message` listener).
   * Carries the screen a customer abandoned on and the error code + session id
   * they reported — the only record of either, and the reference Meta support
   * asks for. Never carries the authorization code or any token.
   */
  | "connect_session_event"
  /** A workspace's connection link made (replacing any previous one). Never carries the token. */
  | "connect_link_issue"
  /**
   * A connection link used by its anonymous bearer: a state minted, or a code
   * exchanged. `actorUserId` is the admin who made the link, since nobody is
   * signed in. Ids and the failure code only, never the token.
   */
  | "connect_link"
  /**
   * A platform's connect session finished on the console's connect page by its anonymous
   * customer. `actorUserId` is `platform`: the account's API key made the session, not a person. Ids and the failure code only.
   */
  | "connect_session"
  /**
   * One template message sent from the console's "Send test" sheet.
   *
   * NEVER carries the recipient or any parameter value. Parameters are message
   * content; the recipient is deliberately omitted, not even as a suffix,
   * because the full number already lives in the data-plane `outbound_messages`
   * row — which retention and `eraseByPhone` govern — while audit logs are not
   * per-phone erasable. A phone number here would silently break GDPR erasure
   * completeness. The record carries wabaId, phoneNumberId, template name,
   * language, the returned messageId, and the failure code as `detail`.
   */
  | "template_test_send"
  /**
   * A running broadcast stopped from the console. Ids only (wabaId, broadcastId):
   * the recipients are phone numbers and audit logs are not per-phone erasable,
   * same rule as `template_test_send`.
   */
  | "broadcast_cancel"
  /**
   * A broadcast started from the console. Ids and counts only (wabaId, phoneNumberId,
   * template, language, the recipient count, broadcastId): never a recipient or a value,
   * same rule as `template_test_send`.
   */
  | "broadcast_create"
  /**
   * A pending scheduled send stopped from the console. Ids only (wabaId, key): never
   * the recipient, same rule as `broadcast_cancel`.
   */
  | "scheduled_cancel"
  /**
   * A scheduled send created from the console. Ids and counts only (wabaId, key, template,
   * how many values): never the recipient or a value, same rule as `template_test_send`.
   */
  | "scheduled_create"
  /**
   * One free-text message sent from the conversation composer.
   *
   * Same rule as `template_test_send`, and for the same reason: the body is
   * message content and the recipient is a phone number, and neither reaches
   * an audit line, because audit logs are not per-phone erasable. The record
   * carries wabaId, phoneNumberId, the returned messageId, and the failure code
   * as `detail`.
   */
  | "text_send"
  /**
   * One emoji reaction sent from the conversation composer (an empty emoji
   * removes it). Same rule as `text_send`: the reacted-to message is content
   * context and the recipient a phone number, so neither is logged. The record
   * carries wabaId, phoneNumberId, the returned messageId and the failure code.
   */
  | "reaction_send"
  /**
   * One message template authored from the console's "New template" sheet.
   *
   * NEVER carries the body text or any example value. Both are message
   * content — the body is the message every future send of this template will
   * carry, and an example is a sample value shown to Meta's reviewers — while
   * audit logs are neither retention-expired nor reachable by `eraseByPhone`.
   * Content here would be unerasable by construction. The record carries
   * wabaId, the template NAME (an identifier, precedented by
   * `template_test_send`), the language, the requested category, and on success
   * the id and status Meta returned.
   */
  | "template_create"
  /** One template translation's content replaced from the console. Carries
   * wabaId, name, language, Graph id and any category change — never content. */
  | "template_edit"
  /** One template translation deleted from the console. Carries wabaId, the
   * template name and its Graph id — identifiers only, never content. */
  | "template_delete"
  /** A WABA and its numbers removed from the workspace. Ids and the phone count only;
   * `detail` is the refusal code, or `not_unsubscribed` when Meta kept the webhook subscription. */
  | "waba_remove"
  | "api_key_issue"
  | "api_key_revoke"
  /** The workspace renamed. Ids only, never the name; `detail` says when the gateway's copy did not follow. */
  | "workspace_rename"
  /** A contract version accepted for the workspace, once per version. Carries the version and the console's language. */
  | "contract_accept"
  /** A platform's return origin set or removed. Carries only `set` or `removed`, never the origin. */
  | "platform_return_origin_write"
  /** The workspace's conversation retention changed. Carries the stored window
   * in days (null = keep forever); no conversation content. */
  | "conversation_retention_set"
  /** Relay-only storage turned on or off. Carries the mode asked for; no counts and no content. */
  | "storage_mode_set"
  /** Whether the workspace handles health data, answered or changed. Carries the answer and the conversation window in days (stored, or asked for when refused). */
  | "health_data_set"
  /** The events held while the workspace was paused, forwarded. Carries the count only. */
  | "held_replay"
  | "export_data"
  | "erase_by_phone"
  | "member_invited"
  /** An invitation cancelled and sent again under a new id. Ids only, never the address. */
  | "invitation_resent"
  | "invitation_canceled"
  | "member_role_changed"
  | "member_removed"
  /**
   * A checkout (or the portal, while a subscription exists) opened from the console. The
   * other funnel steps (`funnel_activated`, `funnel_paid`, `funnel_paused`) are logged
   * by the gateway in this same shape.
   */
  | "funnel_checkout_started"
  /** An agent asked a person to approve sensitive actions; `resource.tool` is the tool that asked. */
  | "agent_elevation_request"
  /** A person approved (or was refused approving) an agent's sensitive actions for 24 hours. */
  | "agent_elevation_approve"
  /** A person accepted an agent's consent: `resource.scopes` are the scopes granted. Never the code. */
  | "agent_grant_issue"
  /** A person ended an agent's elevation, or revoked its grant, under Connected agents. */
  | "agent_elevation_end"
  | "agent_grant_revoke"
  /** A secret claim redeemed. Ids and the kind only, never the token or the secret. */
  | "secret_claim_redeem"
  /** A support copilot host token minted, which starts one session of the account's quota. */
  | "copilot_session_start";

export type AuditResourceScalar = string | number | boolean | null;
export type AuditResourceValue =
  | AuditResourceScalar
  | readonly Record<string, AuditResourceScalar | readonly string[]>[];

export interface AuditEvent {
  action: SensitiveAction;
  /** Who acted. Email domain only is acceptable when the address itself is
   * considered PII by the deployment — the id is the stable actor key. */
  actorUserId: string;
  organizationId: string;
  accountId: string | null;
  /** Resource selectors (wabaId, deliveryId…). Values must be non-sensitive
   * identifiers only. */
  resource?: Record<string, AuditResourceValue>;
  outcome: "success" | "denied" | "failed";
  detail?: string;
  /** Set when an agent acted through MCP, with its OAuth client id. */
  via?: "mcp";
  clientId?: string;
}

export function auditEvent(event: AuditEvent): void {
  console.info(
    JSON.stringify({
      level: "info",
      area: "audit",
      ...event,
      // Defense in depth: strip anything undefined for stable log shape.
      resource: event.resource ?? null,
      detail: event.detail ?? null,
    }),
  );
}
