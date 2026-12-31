-- An approval for one call (eccos-gihv.15): the request keeps the arguments the agent asked with, as
-- JSON, and approving only that call sets "onceUntil" instead of "elevatedUntil". The call deletes
-- the row when it uses it. '' means the arguments were not kept, so only 24 hours can be approved.
-- Apply BEFORE deploying the code that reads it.

alter table "agentElevation" add column "arguments" text not null default '';
alter table "agentElevation" add column "onceUntil" integer;

-- One pending request per call: parallel identical calls insert once, the others read that row.
drop index "agentElevation_pending_idx";
create unique index "agentElevation_pending_idx" on "agentElevation" ("userId", "clientId", "organizationId", "tool", "arguments")
  where "elevatedUntil" is null and "onceUntil" is null;
