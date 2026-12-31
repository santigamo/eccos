---
title: "Connecting a number: troubleshooting"
description: "Fix the errors Meta shows when you connect a WhatsApp Business app number to Eccos (coexistence): #2655122, #3441060, #2655123, #4563004, the QR code step and its access code, an expired attempt and a number that is greyed out. Also payment errors in Meta and the blue badge."
---

This page is for numbers you connect with **"In WhatsApp Business"** and **Open Meta**
on the console's **Numbers** page. Each section is named after the message or error code Meta
shows in its window, so you can match it to your screen.

## How coexistence works

With coexistence your number keeps working in the WhatsApp Business app on your phone while Eccos
uses the same number through Meta's Cloud API. To allow that, Meta requires that the number is not
tied to any other Meta product: another WhatsApp Business account (such as a developer test app),
the Meta AI agent in the app, or a Facebook Page. Meta reports **one blocker at a time**. When you
fix one and try again, the next one can appear. That is expected: each fix removes one tie, and
the connection goes through once none are left.

## Before you start: clear every tie in one go

Because Meta shows one blocker per attempt, it is faster to check all of them before you open
Meta's window. If you have ever used the number with another WhatsApp tool or Meta feature, clear
the ones that apply:

- **Meta's AI agent** in the WhatsApp Business app: see [#3441060](#connected-to-meta-business-agent-3441060).
- **A Facebook Page** linked to the number: see [#2655123](#already-connected-to-a-facebook-page-2655123).
- **An unverified copy** of the number in another WhatsApp Business account, such as a developer
  test app: see [#2655122](#not-eligible-cant-be-shared-with-the-app-2655122).
- **Another WhatsApp provider** (a chatbot, a CRM or an agency) that still has the number: see
  [#3441067](#another-portfolio-or-provider-holds-the-number-3441067).

If Meta's window closes without an error, the console asks where you got stuck and, if Meta
refused the number, which of these it named, then opens the matching fix.

## Quick answers

- **Meta says "Not eligible" or #2655122.** The number sits, unverified, in another WhatsApp
  Business account, often your own developer test app. Unlink it there, then type the number by
  hand in Meta's window.
- **Meta says #3441060, "connected to Meta Business Agent".** The Meta AI agent is on in your
  WhatsApp Business app. It cannot run together with Eccos, so turn it off in the app if you want
  Eccos.
- **Meta says #2655123, "already connected to a Facebook Page".** Unlink the Page from the number.
  Your chats stay; the Page's WhatsApp button and ads that open WhatsApp stop working.
- **I fixed one error and got another.** Normal: Meta shows one blocker at a time. Fix the new one
  and start again.
- **Will my WhatsApp Business app keep working?** Yes. Coexistence keeps the app working on your
  phone. Do not delete anything on the phone.
- **The QR code does not scan.** Choose **"Use an access code instead"** on the same screen.
- **Meta says #4563004, or the pairing with the phone fails.** Update the WhatsApp Business app,
  keep it open with the screen on, and try again; use the access code if the QR code still fails.
- **Meta says #3441067.** Another provider still holds the number. Ask them to release it.
- **The console says "That connection attempt expired before Meta answered".** Start again from
  the Numbers page and go through Meta's window in one go.
- **Messages stopped reaching Eccos after I linked the number to a Facebook Page.** Remove Eccos as
  a partner in your Business Settings, wait a few minutes, then connect again from the Numbers
  page.
- **My number is new to the WhatsApp Business app.** Meta usually wants about a week of real use in
  the app before it allows coexistence.
- **Meta says #141006, a payment method error, but I pay for Eccos.** They are separate payments.
  See [#141006](#payment-method-error-141006).
- **Can my number get the blue badge?** Usually only through Meta Verified, which is paid, while the
  number is in the WhatsApp Business app. See [the blue badge](#the-blue-badge).

## "Not eligible: can't be shared with the app" (#2655122)

**What it means.** The number is greyed out in Meta's list of numbers. It has been added,
unverified, to another WhatsApp Business account in your business portfolio, usually the one
behind a developer test app you created in Meta for Developers. While it sits there, Meta will not
share it with Eccos.

**What you lose.** Nothing. You only remove an unfinished copy of the number from the other
account. Do not delete test numbers, and do not delete anything in the WhatsApp Business app on
your phone.

**Fix it:**

1. Open Meta [Business Settings](https://business.facebook.com/settings) for your business
   portfolio.
2. Go to **Accounts**, then **WhatsApp accounts**, and open the account that holds the unverified
   copy of your number (not the one named after your business that you use every day).
3. Open the **Linked WhatsApp accounts** tab.
4. On the row with your number (marked as not verified), open the **⋯** menu and choose
   **Unlink**.
5. Check that the tab no longer lists your number.

**Retry.** In the Eccos console, open **Numbers** (press **+ Add number** if you already have a number connected) and choose **"In WhatsApp Business"**. When Meta asks for the number, choose **"Add a new phone
number"** and type it by hand instead of picking it from the list.

## "Connected to Meta Business Agent" (#3441060)

**What it means.** The Meta AI agent (Meta Business Agent) is switched on in your WhatsApp
Business app. Meta does not let it run together with an API connection such as Eccos, so you have
to choose one of them.

**What you lose.** The Meta AI agent and its settings. Your chats and the app itself stay.

**Fix it, in the WhatsApp Business app on your phone:**

1. Open **Tools**, then **Meta Business Agent**. It is under Tools, not under Settings.
2. Open **Response settings**.
3. Tap **Disconnect AI**. On iPhone the option is called **Delete your AI agent**.
4. Confirm with **Disconnect and delete my AI**.

Meta's own guide: [turn off the AI agent in WhatsApp Business](https://faq.whatsapp.com/1326310392254030).

**Retry.** Start again from **Numbers** with **"In WhatsApp Business"**.

## "Already connected to a Facebook Page" (#2655123)

**What it means.** The number is linked to a Facebook Page as that Page's WhatsApp number. Meta
will not connect it to Eccos while that link exists.

**What you lose.** The WhatsApp button on the Facebook Page, and ads that open a WhatsApp chat
with this number. Your WhatsApp chats and contacts stay.

**Fix it:**

1. Use the link in Meta's error message to unlink your account, if it shows one.
2. Otherwise, unlink it in the WhatsApp Business app: **Settings**, then **Business tools**, then
   **Facebook & Instagram**, then **Remove WhatsApp**. You can also remove the Page in Meta Business Suite
   under **Settings**, **Accounts**, **Pages**.

**Alternatives** if you want to keep a WhatsApp button on the Page:

- link a different number to the Page, or
- put a `https://wa.me/<your number>` link on the Page instead (the number in international
  format, digits only).

**Retry.** Start again from **Numbers** with **"In WhatsApp Business"**.

## Another portfolio or provider holds the number (#3441067)

**What it means.** The number is still connected to another WhatsApp service, usually a chatbot,
a CRM or an agency you used before. Only they can release it.

**Fix it:**

1. Ask that provider to release the number from their WhatsApp Business account.
2. Wait for their confirmation. It can take a day or two.
3. Start again from **Numbers** with **"In WhatsApp Business"**.

## Messages stopped after linking the number to a Facebook Page

**What it means.** After the number is connected to Eccos, linking it to a Facebook Page can break
Eccos's access to it without any error. Messages still reach your phone, but stop reaching Eccos
and your webhook. Unlinking the Page again does not restore the access on its own.

**Prevent it.** Once the number is connected to Eccos, do not link it to a Facebook Page. Use a
different number for the Page, or a `wa.me` link.

**Fix it:**

1. If the number is still linked to the Facebook Page, unlink it first (see
   [the Facebook Page section](#already-connected-to-a-facebook-page-2655123)). Otherwise Meta
   blocks step 6 with #2655123.
2. Open Meta [Business Settings](https://business.facebook.com/settings) for your business
   portfolio.
3. Go to **Users**, then **Partners**.
4. Select **Eccos** and remove it as a partner.
5. Wait about 5 minutes.
6. In the Eccos console, open **Numbers** (press **+ Add number** if you already have a number connected) and choose **"In WhatsApp Business"**. Go through Meta's window to the end.

Reconnect from the Eccos console, not by adding Eccos as a partner again by hand. Until you
reconnect, sending from Eccos stops too. Then send a test message to the number and check that it
appears in Eccos.

## The QR code on "Import contacts and chat history" doesn't scan

**What it means.** At this step Meta links the WhatsApp Business app on your phone to the
connection. Scanning the QR code sometimes fails.

**Fix it:**

1. On the same screen, choose **"Use an access code instead"**.
2. Enter the code in the WhatsApp Business app as Meta describes, and continue.

If the number is on the phone you are using to read Meta's window, open the console on a computer
instead: a phone cannot scan its own screen.

If Meta says at this step that the number does not have enough activity, see
[the number is new to the WhatsApp Business app](#the-number-is-new-to-the-whatsapp-business-app).

## The pairing with your phone fails (#4563004)

**What it means.** At the QR code step Meta pairs the WhatsApp Business app on your phone with the
connection, and it could not reach the app. That happens when the app is closed, the phone is
asleep, or the app is out of date.

**Fix it:**

1. Update WhatsApp Business from your phone's app store.
2. Open the app and keep it open, with the screen on, until Meta's window finishes.
3. Start again. If the QR code does not scan, choose **"Use an access code instead"**.

## "That connection attempt expired before Meta answered. Start it again."

**What it means.** This message comes from the Eccos console, not from Meta. Meta's window took
too long, so the console stopped waiting. Meta may already have finished its part, so nothing is
lost.

**Fix it:**

1. Open **Numbers** (press **+ Add number** if you already have a number connected) and choose the same option as before.
2. Go through Meta's window in one go, without long pauses. It is usually quick the second time,
   because the blockers are already fixed.

## Number greyed out or not listed in Meta's window

**What it means.** Meta's list of numbers only shows numbers it already knows in your portfolio,
and greys out the ones it will not share as they are. Your number can be missing or greyed out
even when it is ready to connect.

**Fix it:**

1. Choose **"Add a new phone number"**.
2. Type your number by hand and continue.

If Meta then shows an error code, find its section on this page. A greyed-out number with "Not
eligible" is covered in [#2655122](#not-eligible-cant-be-shared-with-the-app-2655122).

## The number is new to the WhatsApp Business app

**What it means.** Meta usually wants a number to have about a week of real use in the WhatsApp
Business app before it allows coexistence. This is what we see in practice, not a rule Meta
documents, and the exact time can vary.

**Fix it.** Keep using the number in the WhatsApp Business app for about a week (sending and
receiving real messages), then start again with **"In WhatsApp Business"**.

## "Your WhatsApp Business app contacts were not imported"

**What it means.** The number is connected and receives messages through Eccos. After connecting,
Eccos asks Meta to import your app contacts and your chat history, and Meta refused one of them,
usually with error `#10` ("Application does not have permission for this action"). Your contacts
and past chats stay in the app on your phone; Conversations shows messages from now on.

**Fix it.** Nothing to do for the import: Meta allows it once per connection and Eccos does not ask
again. The same `#10` often comes with a billing problem on the account, so send a test message.
If sending fails with error `#10` or `2593184`, see
[sending fails with #10 or 2593184](#sending-fails-with-10-or-2593184).

Support can repeat an import only by disconnecting the number and connecting it again through
Meta's window, and Meta may refuse it again. Email support
([support@eccos.chat](mailto:support@eccos.chat)) if you want to try.

## Sending fails with #10 or 2593184

**What it means.** Meta does not accept your payment method for this WhatsApp account. The usual
cause is a credit line from a previous WhatsApp provider still attached to it, even after you
added your own card. The same fix applies when sends fail with #131005 (Access denied) and the
WhatsApp Business app shows no restriction.

**Before you start, check three things:**

- **The right portfolio.** Work in the business portfolio that owns this WhatsApp account; the
  console names it, with its ID, beside the error. Another portfolio of yours shows no WhatsApp
  accounts and no credit lines.
- **The right role.** You need the admin and finance editor roles there. If Meta says you don't
  have edit permission, ask someone who has them: an empty **Credit lines** page then proves
  nothing.
- **Default on the WhatsApp account.** Adding your card to the portfolio, or having it on an ad
  account, is not enough: it must be the default on the WhatsApp account itself.

**Fix it:**

1. In Meta Business Settings, open **Billing and payments**, then **Credit lines**. If a line
   "Allocated from" your previous provider is listed, ask that provider to revoke it.
2. If it already shows as revoked, go to **Accounts**, pick your WhatsApp account, open
   **Payment methods** and choose **Set as default** on your own card.
3. Send a test message again.

Do not link the WhatsApp account to another portfolio from **WhatsApp accounts** → **Add**: that
moves the number, and Meta warns it may lose Meta Verified.

## Payment method error (#141006)

**What it means.** Your WhatsApp account has no payment method that Meta can charge. You can still
answer customers who write to you, up to Meta's 1,000 free replies per number each month, but Meta
blocks the conversations you start, such as templates.

This is not your Eccos subscription. Eccos charges you for Eccos, and Meta charges you directly for
paid WhatsApp messages, such as templates, so paying one does not fix the other.

**Fix it.** In Meta Business Settings, open **Billing and payments**, then **Accounts**, and pick your
WhatsApp account. Under **Payment methods**, add a valid one and choose **Set as default**. A card on
an ad account does not count. If the error stays, follow
[sending fails with #10 or 2593184](#sending-fails-with-10-or-2593184).

## The blue badge

Two different things put a blue badge on a business in WhatsApp:

- **Official Business Account.** Free, and Meta decides each request. Meta asks for at least 30 days
  on the WhatsApp Business Platform, a verified business portfolio and an approved display name. It
  [does not give it to WhatsApp Business app numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/official-business-accounts).
  Meta does not name coexistence there, but
  [other WhatsApp providers](https://docs.360dialog.com/partner/onboarding/whatsapp-coexistence) say
  it rules out coexistence numbers too.
- **Meta Verified.** A paid Meta subscription, and the usual option with coexistence. You subscribe in
  the WhatsApp Business app, if Meta offers it to your business.

You do not need a badge to send or receive messages through Eccos, and Eccos cannot grant one or
speed up Meta's review.

## "Eccos asked Meta to import … and could not confirm that Meta started it"

**What it means.** The number is not connected yet. Eccos could not confirm one of the import
requests (Meta did not answer, answered too late, or failed), and because Meta allows each import
only once, Eccos does not ask again on its own. Your WhatsApp Business app keeps working on your
phone.

**Fix it.** Email Eccos support ([support@eccos.chat](mailto:support@eccos.chat)), who can finish the
connection. Do not connect the number again, here or in a second workspace.

## "Already connected to your workspace …" or "to another Eccos workspace"

**What it means.** The WhatsApp Business account you picked in Meta's window is already connected
to Eccos in a different workspace. Nothing was added to the workspace you are in.

**Fix it.** If the console names the workspace, it is one of yours: press **Open** with its name
to switch to it. If it does not name one, the account belongs to a workspace you are not a member
of: ask an admin of that workspace to invite you.

## What to send support

If none of these sections matches, or a fix does not work, email Eccos support at
[support@eccos.chat](mailto:support@eccos.chat) with:

1. A screenshot of the **whole** Meta window, including the error code (such as `#2655122`) and
   the **Session ID** shown at the bottom.
2. Which option you chose on the Numbers page, and the step where Meta stopped.
3. Any message the Eccos console showed afterwards. When Meta reports an error, the console
   shows a line such as `Meta error 2655123 · session …`; copy it as it is.

The Session ID lets Meta's support find your exact attempt.
