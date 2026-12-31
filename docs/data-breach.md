# Personal data breaches

What to do when personal data may have been seen, changed, lost or made unavailable without permission.
For an outage with no effect on data, use the [runbook](./operations.md#incident--rollback-runbook).

**The clock starts when it is reasonably certain that personal data was affected.** Write that time down
first. Being unsure of the details never delays a notice: send what is known and complete it later.

## 1. Contain and keep the evidence (first hours)

- Stop the leak: roll back the deploy, revoke the key or session, suspend the account, or take the
  route down.
- Technical logs last 7 days, so export the affected ones at once, to private storage.
- Cut off what may be exposed. Do it at once, before waiting for any customer:
  - **API key:** revoke it, then ask the customer to create another.
  - **Console sessions:** delete the rows of `session` in the auth D1, one user's or all of them.
  - **An AI assistant's access:** revoke it under Connected agents, or delete its rows of
    `oauthRefreshToken` and `oauthConsent`. Deleting sessions does not end it. Without the
    `oauthConsent` row a token already issued is refused at once; with it, it lasts up to an hour.
  - **`BETTER_AUTH_SECRET`:** replace it only if it leaked, and not through the plural
    `BETTER_AUTH_SECRETS`, which keeps accepting the old one. It encrypts the second factors and the key
    that signs assistants' tokens, so in the auth D1, straight after:
    1. Delete every row of `jwks`. A new key is made at the next use; until then no assistant can renew
       its access, and tokens signed with the old key are still accepted.
    2. Delete every row of `twoFactor` and set `twoFactorEnabled` to 0 in `user`. Otherwise whoever had a
       second factor cannot sign in. Ask them to set it up again.
  - **Meta token:** connecting the number again does not cancel the old token. The customer first
    removes Eccos's access in Meta Business Settings, then connects again.
  - **Any other secret:** `wrangler secret list` in each Worker's folder names them all, and
    [deployment.md](./deployment.md) says what most of them do. Replacing `ECCOS_TOKEN_ENCRYPTION_KEY`
    makes every customer connect again and save their webhook signing secret again, and loses the
    numbers' stored registration PINs.
- Open an entry in the incident register. It is private and never goes in this repository.

## 2. Assess

- What happened, since when, and is it over?
- Which workspaces and WhatsApp numbers? How many people and records, about?
- What data: content, phone numbers, health data, credentials?
- What harm could it do to those people?
- In which role does Eccos hold the data?
  - **Processor:** messages, contacts and media of a customer's numbers.
  - **Sub-processor:** the same data, when the customer is a platform or agency acting for others. Eccos
    tells the platform, and the platform tells its own customers.
  - **Controller:** console accounts, billing and support.

A provider's notice of its own breach starts the clock too, from the moment it is read.

## 3. Notify

| Who | When | Deadline |
|---|---|---|
| The customer, by email (owners and admins of the workspace, or their designated contact) | Their data, held as processor, is affected | Without undue delay. Target: 24 hours |
| The AEPD, Spain's data protection authority, through its [breach form](https://www.aepd.es/derechos-y-deberes/cumple-tus-deberes/medidas-de-cumplimiento/brechas-de-datos-personales-notificacion), which needs a valid digital certificate | Data Eccos controls is affected, unless a risk to people is unlikely | Without undue delay, and within 72 hours. Later, with the reasons for the delay |
| The people affected | Data Eccos controls is affected and the risk to them is high | Without undue delay |
| Meta, at `vendor-incident@meta.com` | Data received from Meta, or a system that stores it, is affected. Losing it or being unable to reach it counts too | Without undue delay, and within 48 hours |

Meta's rule is clause 3.2 of its [data protection terms](https://www.facebook.com/legal/terms/Privacy):
check the address and the deadline there first. It fixes 48 hours only for some roles and regions, and
Eccos applies them always. Meta is also told what is being fixed, until it is closed. A connector's
incident, such as Muse's, follows the same rule.

For a customer's data, the customer decides whether to notify the authority and the people. Eccos gives
them the information and help they need. Never tell one customer another's name.

Notices use plain language. Each says what happened, the WhatsApp numbers or accounts affected, the
kinds and approximate number of people and records, the likely consequences, what has been done, what
to do now, and a contact: `support@eccos.chat`.

## 4. Close

- Confirm the fix with a test that fails without it.
- Complete the register entry, also when nobody had to be notified, with the reason.
- Send the missing information to everyone notified.
- Review [the security policy](./security-policy.md) if a rule failed or was missing.

## The register

Every breach has an entry: dates it began, was detected and was closed; what happened; data, people and
customers affected; consequences; measures; who was notified and when, or why nobody was.
