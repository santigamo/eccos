---
title: WhatsApp in your own CRM with Supabase
description: "Connect WhatsApp to a CRM you build on Supabase: tables, a signed webhook, replies from your app, and an assistant that stays quiet when a person answers. The number keeps working on the phone."
---

You are building your own CRM on Supabase, by hand or with an AI tool, and want WhatsApp in it without
giving up the app on your phone. This guide adds four things to your project:

- every message, incoming and outgoing, in your own Postgres, including what your team types on the phone;
- delivery and read statuses;
- a function to reply from your CRM;
- a check that keeps an assistant quiet when a person has already answered.

Your data lives in your project. Eccos keeps the connection with Meta.

## Before you start

1. Follow [Getting started](/#getting-started) to connect your number. Choose **In WhatsApp Business** to keep
   using the app on the phone (coexistence).
2. Create an API key and a signing secret in the console, and keep both: they are shown once.
3. Save them as Supabase secrets, with the ids from the **Numbers** page:

   ```bash
   supabase secrets set ECCOS_API_KEY=ek_... ECCOS_WEBHOOK_SECRET=... \
     ECCOS_WABA_ID=... ECCOS_PHONE_NUMBER_ID=...
   ```

Never put the API key or the signing secret in the browser or in the repository.

## 1. The tables

Create a migration with `supabase migration new whatsapp` and paste this. Only people you add to
`crm_members` can read the messages: signing up to your app is not enough.

```sql
create table public.crm_members (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.whatsapp_messages (
  waba_id text not null,
  message_id text not null,
  phone_number_id text,
  contact text not null,        -- phone number, or BSUID when Meta withholds the number
  contact_user_id text,         -- BSUID, when Meta sends one
  contact_name text,
  source text not null check (source in ('customer', 'phone', 'crm', 'bot')),
  imported boolean not null default false,
  type text not null,
  body text,
  event jsonb,                  -- the whole Eccos event: media ids, ad referral, quoted message
  sent_at timestamptz not null,
  primary key (waba_id, message_id)
);
create index on public.whatsapp_messages (waba_id, phone_number_id, contact, sent_at desc);

create table public.whatsapp_statuses (
  waba_id text not null,
  message_id text not null,
  status text not null,
  error_code text,
  error_message text,
  at timestamptz not null,
  primary key (waba_id, message_id, status)
);

-- Stores one webhook batch: all of it or none of it. Safe to run twice with the same batch.
create function public.ingest_whatsapp(payload jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  waba text := payload ->> 'wabaId';
  e jsonb;
  outgoing boolean;
begin
  for e in select value from jsonb_array_elements(payload -> 'events') loop
    if e ->> 'type' in ('sent', 'delivered', 'read', 'failed') then
      insert into public.whatsapp_statuses
      values (waba, e ->> 'transportMessageId', e ->> 'type', e ->> 'errorCode', e ->> 'errorMessage',
        to_timestamp((e ->> 'at')::bigint / 1000.0))
      on conflict do nothing;
    elsif e ->> 'type' in ('reply', 'message', 'echo', 'message_echo', 'history_message') then
      outgoing := e ->> 'type' in ('echo', 'message_echo') or coalesce(e ->> 'direction', '') = 'echo';
      insert into public.whatsapp_messages as m
        (waba_id, message_id, phone_number_id, contact, contact_user_id, contact_name,
         source, imported, type, body, event, sent_at)
      values (
        waba, e ->> 'messageId', e ->> 'phoneNumberId',
        case when outgoing then e ->> 'to' else e ->> 'from' end,
        case when outgoing then e ->> 'toUserId' else e ->> 'fromUserId' end,
        coalesce(e ->> 'contactName', e ->> 'profileName'),
        case when outgoing then 'phone' else 'customer' end,
        e ->> 'type' = 'history_message',
        coalesce(e ->> 'messageType', 'text'),
        coalesce(e ->> 'text', e #>> '{media,caption}', e #>> '{interactive,body}'),
        e,
        to_timestamp((e ->> 'at')::bigint / 1000.0))
      -- An imported file can come first as a placeholder and again, complete, later.
      on conflict (waba_id, message_id) do update
        set type = excluded.type, body = excluded.body, event = excluded.event
        where m.imported and excluded.imported;
    end if;
    -- Any other type is ignored: Eccos can add new ones.
  end loop;
end $$;

-- Statuses can arrive in any order, so the furthest one wins.
create view public.whatsapp_conversation with (security_invoker = true) as
select m.*, coalesce(
  (select s.status from public.whatsapp_statuses s
   where s.waba_id = m.waba_id and s.message_id = m.message_id
   order by array_position(array['failed', 'read', 'delivered', 'sent'], s.status) limit 1),
  m.event ->> 'status') as status
from public.whatsapp_messages m;

-- True when a person, on the phone or in the CRM, wrote to this customer recently.
create function public.person_is_answering(
  waba text, number_id text, customer text, quiet_for interval default '3 hours'
) returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.whatsapp_messages
    where waba_id = waba and phone_number_id = number_id and contact = customer
      and source in ('phone', 'crm') and not imported and sent_at > now() - quiet_for);
$$;

alter table public.crm_members enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_statuses enable row level security;

create policy "see your own membership" on public.crm_members for select to authenticated
  using (user_id = (select auth.uid()));
create policy "members read messages" on public.whatsapp_messages for select to authenticated
  using (exists (select 1 from public.crm_members where user_id = (select auth.uid())));
create policy "members read statuses" on public.whatsapp_statuses for select to authenticated
  using (exists (select 1 from public.crm_members where user_id = (select auth.uid())));

revoke all on public.crm_members, public.whatsapp_messages, public.whatsapp_statuses,
  public.whatsapp_conversation from anon, authenticated;
grant select on public.crm_members, public.whatsapp_messages, public.whatsapp_statuses,
  public.whatsapp_conversation to authenticated;
grant select, insert, update, delete on public.crm_members, public.whatsapp_messages,
  public.whatsapp_statuses to service_role;
grant select on public.whatsapp_conversation to service_role;

revoke execute on function public.ingest_whatsapp(jsonb),
  public.person_is_answering(text, text, text, interval) from public, anon, authenticated;
grant execute on function public.ingest_whatsapp(jsonb),
  public.person_is_answering(text, text, text, interval) to service_role;
```

Run `supabase db push`, then add yourself, with your id from **Authentication > Users**:

```sql
insert into public.crm_members (user_id) values ('your-user-id');
```

## 2. Receive messages

Create `supabase/functions/eccos-webhook/index.ts`. It checks the signature, stores the batch and
answers. If the database fails it answers `500`, and Eccos [sends the batch again](/webhooks#acknowledging-and-retrying).

```ts
import { withSupabase } from "npm:@supabase/server@1";

const secret = Deno.env.get("ECCOS_WEBHOOK_SECRET");
if (!secret) throw new Error("ECCOS_WEBHOOK_SECRET is not set");

async function verifyEccos(rawBody: string, header: string | null, secret: string): Promise<boolean> {
  const hex = header?.startsWith("sha256=") ? header.slice(7) : "";
  if (!/^[0-9a-f]{64}$/.test(hex)) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16));
  return crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(rawBody));
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    const rawBody = await req.text();
    if (!(await verifyEccos(rawBody, req.headers.get("x-eccos-signature"), secret))) {
      return new Response("bad signature", { status: 401 });
    }
    const { error } = await ctx.supabaseAdmin.rpc("ingest_whatsapp", { payload: JSON.parse(rawBody) });
    if (error) {
      console.error("WhatsApp batch not stored:", error.code);
      return new Response("not stored", { status: 500 });
    }
    return new Response("ok");
  }),
};
```

Eccos signs its requests but has no Supabase user, so turn off Supabase's own check for this function
in `supabase/config.toml`. The signature is what protects it.

```toml
[functions.eccos-webhook]
verify_jwt = false
```

Run `supabase functions deploy eccos-webhook`. In the Eccos console, under **Webhooks**, set the
**Forwarding URL** to `https://<project-ref>.supabase.co/functions/v1/eccos-webhook` and the signing
secret you saved.

## 3. Reply from your CRM

Create `supabase/functions/whatsapp-send/index.ts`. Only a member can send, and the API key never
reaches the browser.

```ts
import { withSupabase } from "npm:@supabase/server@1";

const waba = Deno.env.get("ECCOS_WABA_ID")!;
const number = Deno.env.get("ECCOS_PHONE_NUMBER_ID")!;

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    const { data: member } = await ctx.supabase.from("crm_members").select("user_id").maybeSingle();
    if (!member) return Response.json({ error: "forbidden" }, { status: 403 });

    const { to, text, requestId } = await req.json();
    if (![to, text, requestId].every((value) => typeof value === "string" && value.trim())) {
      return Response.json({ error: "to, text and requestId are required" }, { status: 400 });
    }

    const response = await fetch(`https://api.eccos.chat/v1/wabas/${waba}/phones/${number}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${Deno.env.get("ECCOS_API_KEY")}`,
        "Content-Type": "application/json",
        "Idempotency-Key": requestId,
      },
      body: JSON.stringify({ to, type: "text", text: { body: text } }),
    });
    const result = await response.json();
    if (!response.ok) return Response.json(result, { status: response.status });

    const id = result.messages[0].id;
    const { error } = await ctx.supabaseAdmin.from("whatsapp_messages").upsert({
      waba_id: waba, message_id: id, phone_number_id: number, contact: to,
      source: "crm", type: "text", body: text, sent_at: new Date().toISOString(),
    }, { onConflict: "waba_id,message_id", ignoreDuplicates: true });
    if (error) {
      console.error("Sent but not stored:", error.code);
      return Response.json({ error: "sent but not stored; retry with the same requestId" }, { status: 500 });
    }
    return Response.json({ id });
  }),
};
```

Run `supabase functions deploy whatsapp-send` and call it from your app. Create `requestId` once per
message and reuse it if you retry: the customer gets the message [once](/idempotency).

```ts
const requestId = crypto.randomUUID();
await supabase.functions.invoke("whatsapp-send", { body: { to: contact, text, requestId } });
```

- `to` is the `contact` of the conversation. It can be a BSUID, not only a phone number.
- Free text only reaches customers who wrote in the last 24 hours. After that, send an
  [approved template](/sending-messages).
- A `200` means Meta accepted the message. Whether it arrived is in `status`, a moment later.
- `auth: "user"` needs a project with [JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys).
  Older projects that still sign with the legacy secret get a `401`: migrate them first.

Show a conversation from your app:

```ts
const { data } = await supabase.from("whatsapp_conversation").select("*")
  .eq("contact", contact).order("sent_at", { ascending: false }).limit(50);
```

## 4. Keep the assistant quiet when a person answers

What your team types on the phone arrives as an [`echo`](/event-reference#echo-and-message_echo-messages-sent-from-the-whatsapp-business-app)
and is stored with `source = 'phone'`. Ask right before the assistant sends, not when it starts thinking:

```ts
const { data: answering, error } = await ctx.supabaseAdmin.rpc("person_is_answering", {
  waba, number_id: number, customer: contact,
});
if (error || answering) return; // when in doubt, stay quiet
```

Store what the assistant sends with `source: "bot"`, so that it does not silence itself. Never answer
messages with `imported = true`: they are chats from before you connected the number.

If someone answers on the phone in the same instant, both messages can go out: the echo takes a moment to
arrive.

## Check it before real customers

- Write to the number from another phone: the message appears with `source = 'customer'`.
- Answer from the WhatsApp Business app: it appears with `source = 'phone'`.
- Sign in with a user that is not in `crm_members`: they must see no messages and be unable to send.
- Call the webhook without a signature: it must answer `401`.
- Find out where your backups are and restore one. Free Supabase projects have
  [no backups and are paused when inactive](https://supabase.com/pricing).

Edits, deleted messages and reactions are stored as rows of their own, with the original message's id in
`event`. To keep photos, voice notes and documents, [download them](/data-endpoints#media-files) and save
them in Supabase Storage.

## Hand it to your AI tool

Paste this into Claude Code, Codex, Cursor or Lovable:

```text
Add WhatsApp to this Supabase project following https://docs.eccos.chat/supabase exactly.
Create the migration and the two Edge Functions as written, then connect them to my contacts screen.
Do not weaken the row level security, the signature check or the crm_members check.
Never put ECCOS_API_KEY or ECCOS_WEBHOOK_SECRET in client code: ask me to set them as Supabase secrets.
When you finish, go through "Check it before real customers" and tell me what you could not verify.
```

Building a CRM for several businesses, each with its own number? Start with
[Building a platform on Eccos](/platforms) and add the business to every table and policy.
