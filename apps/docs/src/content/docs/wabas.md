---
title: WABAs and references
description: "List the WhatsApp Business Accounts your Eccos account holds, in every state, and tag each one with your own reference to find it again."
---

## Listing WABAs

```
GET  /v1/wabas?reference={reference}&phoneNumberId={phoneNumberId}
```

Returns every WABA your account holds, whatever its state, including one still being set up or
one with no number yet. Both parameters are optional: `reference` keeps the WABAs tagged with
that reference, and `phoneNumberId` keeps the WABA that holds that number.

```json
{ "ok": true,
  "wabas": [ { "wabaId": "102290129340398", "reference": "customer-42", "status": "active",
               "phones": [ { "phoneNumberId": "106540352242922", "displayPhoneNumber": "+34 600 00 00 00" } ] },
             { "wabaId": "108340923411209", "reference": "customer-43", "status": "failed",
               "reason": "no phone number", "sessionId": "cs_8f2c41d0a9b34e7c8d5f1a2b3c4d5e6f", "phones": [] } ] }
```

| `status` | Meaning |
|---|---|
| `pending` | Being set up; Eccos keeps trying on its own |
| `active` | Connected: sends and receives |
| `failed` | Setup stopped; `reason` says why. Connect the number again |
| `disconnected` | Meta removed access; `reason` gives Meta's cause. Connect the number again |

`reason` is present only when there is one. `sessionId` names the
[connect session](/connect-sessions) of the WABA's last connection, when it came through one: use it
to find what became of a session whose notice you did not get.

## Tagging a WABA with your reference

```
PATCH /v1/wabas/{wabaId}     {"reference": "customer-42"}
```

Stores your own id for the WABA, such as the customer it belongs to on your platform, so you can
find it with `GET /v1/wabas?reference=`. A [connect session](/connect-sessions) sets it for you.
The reference is 1 to 128 printable ASCII characters; spaces around it are trimmed. Several WABAs
may share one reference.

A reference is set once. Sending the same reference again answers `200` and changes nothing; a
different one answers `409` `{"ok":false,"error":"reference_conflict"}`. A success answers
`{ "ok": true, "waba": { ... } }` with the WABA as `GET /v1/wabas` lists it.

Errors: `400` for a missing or invalid `reference`, `404` for an unknown WABA, and `409` when the
WABA already has another reference.

Every [webhook](/webhooks) batch carries its `wabaId`, so one URL can serve all your WABAs.
