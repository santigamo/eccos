---
title: Connect sessions
description: "Let your customers connect their WhatsApp number from your platform: a one-time Embedded Signup link that returns to your site, and the notices when a WABA connects, disconnects or is suspended."
---

A connect session lets a customer of your platform connect their WhatsApp number to your Eccos
account without the console: you create a one-time link, send their browser to it, and they come
back to your site once Meta's signup is done.

## Permission

Connect sessions are enabled per account by Eccos: ask support
([support@eccos.chat](mailto:support@eccos.chat)) to enable your account as a platform. Until then, `POST /v1/connect-sessions` answers `403` `{"ok":false,"error":"platform_not_enabled"}`.

Then set your return origin in the console, under **Webhooks**: the one `https` origin your
customers come back to, such as `https://app.example.com`, with no path. An owner or admin sets it;
changing or removing it asks for their two-factor code when they set one up. Until it is set, sessions are refused with
`400` `{"ok":false,"error":"return_origin_not_set"}`.

## Creating a session

```
POST /v1/connect-sessions     {"reference": "customer-42", "returnUrl": "https://app.example.com/whatsapp/done"}
```

Create one when your customer clicks to connect, and send their browser to `url` straight away.
The link opens Eccos's connect page, where your customer connects the number they use in the
WhatsApp Business app (the app keeps working, with its chats) or a new number. It answers `201`:

```json
{ "ok": true, "url": "https://api.eccos.chat/connect?state=6d1f...", "sessionId": "cs_8f2c41d0a9b34e7c8d5f1a2b3c4d5e6f",
  "expiresAt": 1767232800000 }
```

- `reference` is your id for the customer, with the rules of
  [`PATCH /v1/wabas/{wabaId}`](/wabas#tagging-a-waba-with-your-reference). Every WABA the customer
  connects gets it, unless that WABA already has a reference.
- `returnUrl` must be `https` and on exactly your return origin: same scheme, host and port. Its
  path and query are yours.
- `url` works once, for 2 hours (`expiresAt`, in milliseconds). Whoever holds it can connect a
  number to your account, so do not store, log or share it.
- `sessionId` is public: it comes back on `returnUrl`, in the notice and in
  [`GET /v1/wabas`](/wabas#listing-wabas).

Errors: `400` for a missing or invalid `reference`, a `returnUrl` off your return origin
(`return_url_not_allowed`), or no return origin set (`return_origin_not_set`), `401` for a missing
or unknown key, and `403` when connect sessions are not enabled for the account
(`platform_not_enabled`), or with `account_suspended` when Eccos suspended it. A link handed out
before a suspension comes back with `connectError=failed`.

## Coming back

When the signup ends, the browser lands on `returnUrl` with `session=<sessionId>` added, and
`connectError=<code>` when no number was connected:

| `connectError` | Meaning |
|---|---|
| `denied` | The customer cancelled, did not grant access, or went back without connecting |
| `state` | The link was already used, or expired |
| `no_waba` | The customer's Meta login has no WhatsApp Business Account |
| `owned` | Every WABA found belongs to another Eccos account |
| `subscription_required` | Your account may not add more numbers |
| `failed` | Anything else; create a new session and try again |

The query is a hint for your page, not proof: anyone can open your `returnUrl` with any query. Rely
on the [`waba_connected`](#waba_connected) notice, or on `GET /v1/wabas?reference=`, where each WABA
shows the `sessionId` of its last connection. If your return origin changed or was removed since the
session was created, or the session expired, the browser stays on Eccos's own page instead.

## Notices

While connect sessions are enabled for your account, with or without a return origin, your
[webhook](/webhooks) also receives five
notices from Eccos, for every WABA of the account: `waba_connected`, `waba_disconnected`,
`waba_suspended`, `waba_unsuspended` and
[`template_status`](/webhooks#template-status-notices), signed and in the same `{ "wabaId", "events" }`
body as WhatsApp events, but always in a batch of their own: tell them apart by `type`. An account
without connect sessions gets the same notices while it has them on
([who gets them](/webhooks#notices)); having them on does not enable connect sessions. They are not
stored as events: [`GET /v1/wabas/{wabaId}/events`](/data-endpoints#events) does not return them,
and `GET /v1/wabas` is the state to check against. Deduplicate by `(wabaId, type, at)`.

### `waba_connected`

```json
{ "type": "waba_connected", "at": 1767225600000, "reference": "customer-42", "sessionId": "cs_8f2c41d0a9b34e7c8d5f1a2b3c4d5e6f",
  "phones": [ { "phoneNumberId": "106540352242922", "displayPhoneNumber": "+34 600 00 00 00" } ] }
```

Sent when a WABA is ready to send and receive: after a connect session, a connection from the
console, a reconnection, when Meta lifts a ban, when a `coexistence_lapsed` number returns to
`CONNECTED`/`CLOUD_API`, or when a number added to the WABA in WhatsApp
Manager is adopted (its first messages are kept and delivered). `reference` is the WABA's reference, `null` when
it has none. `sessionId` is present only when a connect session connected it. A reference is never
changed: when the session asked for a different one, `referenceConflict` carries the one it asked
for.

A WABA that Eccos suspended stays suspended when it is connected again: `waba_connected` arrives with
no new `waba_suspended`, so check `suspended` in `GET /v1/wabas` before you treat it as able to send.

Reconnecting a number that is already active keeps it sending and receiving while Eccos sets up the
new connection; `waba_connected` arrives once that is done, and only then does `GET /v1/wabas` show
the new `sessionId`. If the reconnection fails, the WABA stays as it was, with neither.

### `waba_disconnected`

```json
{ "type": "waba_disconnected", "at": 1767225600000, "reason": "partner_removed" }
```

Sent when Meta removes Eccos's access to the WABA, or when every registered number drops off the
Cloud API twice in a row. `reason` is `account_deleted`,
`partner_removed`, `app_uninstalled`, `account_disabled`, `not_found`, `token_invalid`,
`no_permission` or `coexistence_lapsed`. Removing a WABA yourself, from the console, sends nothing.
It is sent again, with a new `at`, when Meta names another cause for a `coexistence_lapsed` WABA: act on the latest `reason`.

### `waba_suspended` and `waba_unsuspended`

```json
{ "type": "waba_suspended", "at": 1767225600000 }
```

Sent when Eccos suspends one WABA for a policy reason, and `waba_unsuspended`, with the same fields,
when Eccos lifts it. Meanwhile its sends answer
[`403 waba_suspended`](/errors-and-rate-limits#errors), and running broadcasts and pending scheduled
sends wait; it still receives, and your other WABAs are not affected. A WABA suspended while it was
in no account sends no notice when it connects: `suspended` in
[`GET /v1/wabas`](/wabas#listing-wabas) is the state.
