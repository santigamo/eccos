-- Who accepted which contract version for each workspace (docs/operations.md, "Contract acceptance").
-- One row per workspace and version; the first one stays and rows are never updated.
-- No foreign keys on purpose: deleting a user or a workspace must neither delete this record nor be blocked by it.
-- "acceptedAt" is epoch milliseconds. The console's own table, not Better Auth's.
-- Apply BEFORE deploying the code that reads it.

create table "contractAcceptance" (
  "organizationId" text not null,
  "version" text not null,
  "userId" text not null,
  "locale" text not null,
  "acceptedAt" integer not null,
  primary key ("organizationId", "version")
);
