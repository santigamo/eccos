-- Support copilot sessions: one row per session start counted against the account's quota; the
-- host tokens minted for one console session within 25 minutes share it
-- (docs/auth-tenancy-contract.md, "Support copilot"). "id" is the jti of the session's first token.
-- Times are epoch milliseconds. The console's own table, not Better Auth's.
-- Apply BEFORE deploying the code that reads it.

create table "copilotSession" (
  "id" text not null primary key,
  "accountId" text not null,
  "organizationId" text not null,
  "userId" text not null references "user" ("id") on delete cascade,
  "sessionId" text not null,
  "createdAt" integer not null
);

create index "copilotSession_account_idx" on "copilotSession" ("accountId", "createdAt");
