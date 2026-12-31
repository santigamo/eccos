# Personal data breaches

What to do when personal data may have been seen, changed, lost or made unavailable without permission.
For an outage with no effect on data, use the [runbook](./operations.md#incident--rollback-runbook).

**The clock starts when it is reasonably certain that personal data was affected.** Write that time down
first. Being unsure of the details never delays a notice: send what is known and complete it later.

## 1. Contain and keep the evidence (first hours)

- Stop the leak: roll back the deploy, revoke the key or session, suspend the account, or take the
  route down.
- Technical logs last 7 days, so export the affected ones at once, to private storage.
- Rotate what may be exposed:
  - `BETTER_AUTH_SECRET`: see [auth-hardening.md](./auth-hardening.md#operator-responsibilities).
  - Meta tokens: the numbers affected have to be connected again.
  - API keys and signing secrets: their customer has to replace them.
- Open an entry in the incident register. It is private and never goes in this repository.

## 2. Assess

- What happened, since when, and is it over?
- Which workspaces and WhatsApp numbers? How many people and records, about?
- What data: content, phone numbers, health data, credentials?
- What harm could it do to those people?
- In which role does Eccos hold the data?
  - **Processor:** messages, contacts and media of a customer's numbers.
  - **Controller:** console accounts, billing and support.

## 3. Notify

| Who | When | Deadline |
|---|---|---|
| The customer (owners and admins of the workspace, or their designated contact) | Their data, held as processor, is affected | Without undue delay. Target: 24 hours |
| The AEPD, Spain's data protection authority, through its [online form](https://sedeagpd.gob.es/) | Data Eccos controls is affected, unless a risk to people is unlikely | 72 hours |
| The people affected | Data Eccos controls is affected and the risk to them is high | Without undue delay |
| Meta, at `vendor-incident@meta.com` | Data received from Meta, or a system that stores it, is affected. Losing it or being unable to reach it counts too | Without undue delay, and within 48 hours |

Meta's rule is clause 3.2 of its [data protection terms](https://www.facebook.com/legal/terms/Privacy):
check the address and the deadline there first. It fixes 48 hours only for some roles and regions, and
Eccos applies them always. Meta is also told what is being fixed, until it is closed. A connector's
incident, such as Muse's, follows the same rule.

For a customer's data, the customer decides whether to notify the authority and the people. Eccos gives
them the information and help they need. Never tell one customer another's name.

The notice says what happened, the numbers affected, the kinds and approximate number of people and
records, the likely consequences, what has been done, what to do now, and a contact: `support@eccos.chat`.

## 4. Close

- Confirm the fix with a test that fails without it.
- Complete the register entry, also when nobody had to be notified, with the reason.
- Send the missing information to everyone notified.
- Review [the security policy](./security-policy.md) if a rule failed or was missing.

## The register

Every breach has an entry: dates it began, was detected and was closed; what happened; data, people and
customers affected; consequences; measures; who was notified and when, or why nobody was.
