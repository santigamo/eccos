# Security policy

Applies to Eccos Cloud: the gateway, the console, the MCP server, the sites, and the accounts and
computer used to run them. A self-hosted installation is its operator's responsibility.

- **Owner:** the founder, the only person with access to production.
- **In force from:** 2027-01-01. **Next review:** 2027-07-01, and after any incident or large change.
- Eccos holds no security certification and has had no external audit.

## Rules

1. **Least data.** Eccos stores what the service needs, for the periods in the contract (section A.13)
   and [privacy.md](./privacy.md). Message content, tokens and secrets never reach the logs.
2. **Least access.** One person has access to production, with a second factor on every provider
   account, a password manager and an encrypted disk. Customer content is read only to provide the
   service, answer a support request, resolve an incident or comply with the law.
3. **Isolation.** Every request checks which account a number belongs to. A change that touches this
   carries a test with two accounts.
4. **Encryption.** TLS in transit, provider encryption at rest, and AES-256-GCM for Meta tokens.
   Credentials never appear in analytics. An API key reaches an AI assistant only through a single-use
   claim; a connection link, meant to be handed to a person, is returned to the assistant that asks for it.
5. **Changes.** Code reaches production from `main`, after the CI checks pass. Secrets never enter the
   repository; GitHub blocks a push that contains one it recognises.
6. **Vulnerabilities.** GitHub alerts on vulnerable dependencies. The clock starts at the alert or report:

   | Severity, in code that runs in production | Fixed or mitigated within |
   |---|---|
   | Critical | 3 days |
   | High | 14 days |
   | Others | The next review of dependencies, at least quarterly |

   One that cannot be reached in production, such as a build tool's, may wait, with the reason written down.
7. **Sub-processors.** Each provider that processes customers' data on Eccos's behalf has a data
   processing agreement, is listed in the contract (section A.14) and receives only what its task needs.
   The list is reviewed with this policy.
8. **Incidents.** [data-breach.md](./data-breach.md) for personal data, and the
   [runbook](./operations.md#incident--rollback-runbook) for outages.
9. **Recovery.** Cloudflare can restore the databases to any point of the last 30 days. Media files have
   no such recovery. The restore is [rehearsed](./data-lifecycle.md#restoring-to-a-point-in-time) once a
   year, first on 2026-12-31 with test data.

## Risks

The technical threats and their mitigations are in [threat-model.md](./threat-model.md). These are the
main risks to the people whose data Eccos handles:

| Risk | Likelihood | Impact | What reduces it | What remains |
|---|---|---|---|---|
| One customer sees another's messages | Low | High | Storage per WABA, ownership checks, two-account tests | A bug in a check |
| A provider account of the founder is taken over | Low | High | Second factor, password manager, no shared access | One person holds every key |
| A customer's API key or session is stolen | Medium | High | Hashed and revocable keys, roles, optional second factor | The second factor is optional |
| A known flaw in a dependency is exploited | Medium | High | Rule 6 and fixed versions | Flaws not yet published |
| A customer's AI assistant is tricked into acting | Medium | Medium | Eccos gives it no message text; separate scopes; human approval of delicate actions | Text from its other sources, and an assistant with permission to send |
| Data is lost | Low | High | 30-day recovery of the databases | No recovery of deleted media files, no second region, and restoring messages needs code Eccos does not have yet |
| The founder is unavailable | Medium | Medium | Open source, export of the data | No substitute |

## Reporting a vulnerability

See [SECURITY.md](../SECURITY.md#reporting-a-vulnerability).
