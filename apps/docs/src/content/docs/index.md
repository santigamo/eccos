---
title: WhatsApp API on Eccos Cloud
description: "Send WhatsApp messages over HTTP and receive incoming messages and delivery statuses on your own webhook with the Eccos Cloud API."
---

Integration guide for Eccos Cloud: send WhatsApp messages over HTTP and receive incoming
messages and delivery statuses on your own webhook. Eccos is a thin layer over the official
Meta WhatsApp Cloud API, so message bodies are Meta's own format
([message reference](https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages)).

- API base URL: `https://api.eccos.chat`
- Console: `https://app.eccos.chat`

## Getting started

1. Sign up at [app.eccos.chat](https://app.eccos.chat/signup).
2. **Numbers**: connect a WhatsApp number with Meta Embedded Signup. Under **Where is your
   number?**, choose **In WhatsApp Business** to keep using the app on your phone alongside the API
   (coexistence), or **It's a new number**. The second option takes a number
   that is on WhatsApp today off the app. The Numbers page then lists each number with its
   **Phone number ID** and **WABA** (WhatsApp Business Account) id. You need the WABA id in every
   API call. If Meta refuses the number, see
   [Connecting a number: troubleshooting](/connect-troubleshooting).
3. **API keys** (under Setup, for an owner or admin): enter a label and press **Create key**. The key (prefix `ek_`) is
   shown once; store it. You can revoke it from the same list.
4. **Webhooks**, **Forwarding target**: set the **Forwarding URL** (HTTPS) and a **Signing secret**
   (type one or press **Generate**), then **Save**. The secret is write-only: the console never
   shows it again, so keep your own copy. See [Webhooks](/webhooks).
5. **First message**: send a template to your own mobile, with your WABA id and key. New WABAs
   usually have Meta's `hello_world`; [list your templates](/sending-messages#templates) if not.

   ```bash
   curl -X POST https://api.eccos.chat/v1/wabas/$WABA_ID/messages \
     -H "Authorization: Bearer $ECCOS_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{"to":"34600000000","type":"template","template":{"name":"hello_world","language":{"code":"en_US"}}}'
   ```

   Reply to it from that phone. Your webhook receives the template's `sent` and `delivered`
   [statuses](/event-reference) and a `reply` event with what you wrote. The
   [events read](/data-endpoints#events) returns the same events.

Building your own CRM on Supabase? [This guide](/supabase) has the tables and the functions.

Building a product whose customers each connect their own WhatsApp number? See
[Building a platform on Eccos](/platforms).

Building an AI agent that answers your customers on WhatsApp? See
[WhatsApp agents with eve and Chat SDK](/eve).

Want an AI assistant such as Claude or ChatGPT to set up and check your WhatsApp for you? See
[AI agents (MCP)](/mcp).

## API routes

Every route takes an [API key](/authentication).

| Route | Page |
|---|---|
| `GET /v1/wabas` | [List WABAs](/wabas#listing-wabas) |
| `PATCH /v1/wabas/{wabaId}` | [Tag a WABA with your reference](/wabas#tagging-a-waba-with-your-reference) |
| `GET /v1/wabas/{wabaId}/health` | [Health of a WABA](/wabas#health-of-a-waba) |
| `POST /v1/connect-sessions` | [Create a connect session](/connect-sessions#creating-a-session) |
| `POST /v1/wabas/{wabaId}/messages` | [Send a message](/sending-messages) |
| `POST /v1/wabas/{wabaId}/phones/{phoneNumberId}/messages` | [Send from one number](/sending-messages) |
| `GET /v1/wabas/{wabaId}/templates` | [List templates](/sending-messages#templates) |
| `POST /v1/wabas/{wabaId}/templates` | [Create a template](/sending-messages#create-a-template) |
| `POST /v1/wabas/{wabaId}/templates/{templateId}` | [Edit a template](/sending-messages#edit-a-template) |
| `DELETE /v1/wabas/{wabaId}/templates/{templateId}` | [Delete a template](/sending-messages#delete-a-template) |
| `POST /v1/wabas/{wabaId}/template-samples` | [Upload a header sample](/sending-messages#upload-a-header-sample) |
| `POST /v1/wabas/{wabaId}/broadcasts` | [Create a broadcast](/bulk-sending#create-a-broadcast) |
| `POST /v1/wabas/{wabaId}/phones/{phoneNumberId}/broadcasts` | [Broadcast from one number](/bulk-sending#create-a-broadcast) |
| `GET /v1/wabas/{wabaId}/broadcasts` | [List broadcasts](/bulk-sending#follow-it) |
| `GET /v1/wabas/{wabaId}/broadcasts/{broadcastId}` | [Follow a broadcast](/bulk-sending#follow-it) |
| `GET /v1/wabas/{wabaId}/broadcasts/{broadcastId}/recipients` | [List a broadcast's recipients](/bulk-sending#follow-it) |
| `POST /v1/wabas/{wabaId}/broadcasts/{broadcastId}/cancel` | [Cancel a broadcast](/bulk-sending#cancel-it) |
| `PUT /v1/wabas/{wabaId}/scheduled/{key}` | [Schedule or move a send](/scheduled-sends#schedule-one) |
| `PUT /v1/wabas/{wabaId}/phones/{phoneNumberId}/scheduled/{key}` | [Schedule from one number](/scheduled-sends#schedule-one) |
| `GET /v1/wabas/{wabaId}/scheduled` | [List scheduled sends](/scheduled-sends#follow-it) |
| `GET /v1/wabas/{wabaId}/scheduled/{key}` | [Follow a scheduled send](/scheduled-sends#follow-it) |
| `DELETE /v1/wabas/{wabaId}/scheduled/{key}` | [Cancel a scheduled send](/scheduled-sends#move-or-cancel) |
| `GET /v1/wabas/{wabaId}/events` | [Read stored events](/data-endpoints#events) |
| `GET /v1/wabas/{wabaId}/media/{mediaId}` | [Download a media file](/data-endpoints#media-files) |
| `GET /v1/wabas/{wabaId}/export` | [Export a WABA's data](/data-endpoints#data-endpoints) |
| `POST /v1/wabas/{wabaId}/privacy/erasure` | [Erase a customer](/data-endpoints#data-endpoints) |
