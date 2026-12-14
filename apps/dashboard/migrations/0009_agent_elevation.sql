-- Elevation for agents (openspec/changes/add-mcp-server design § 3.3): one row per approval request
-- for a grant (user, OAuth client, workspace). A person approving it sets "elevatedUntil", 24 hours
-- out, which opens the step-up tools to that grant until then. Times are epoch milliseconds.
-- The console's own table, not Better Auth's. Apply BEFORE deploying the code that reads it.

create table "agentElevation" (
  "id" text not null primary key,
  "userId" text not null references "user" ("id") on delete cascade,
  "clientId" text not null,
  "organizationId" text not null,
  "tool" text not null,
  "createdAt" integer not null,
  "expiresAt" integer not null,
  "elevatedUntil" integer
);

create index "agentElevation_grant_idx" on "agentElevation" ("userId", "clientId", "organizationId");

-- One pending request per grant: parallel requests insert once, the others read that row.
create unique index "agentElevation_pending_idx" on "agentElevation" ("userId", "clientId", "organizationId") where "elevatedUntil" is null;
