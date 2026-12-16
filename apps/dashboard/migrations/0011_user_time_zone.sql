-- The IANA time zone a user's browser last reported (Europe/Madrid). Mail and agents write
-- times in it, since no browser is at hand to ask. Null until the user's next visit.
-- Apply BEFORE deploying the code that reads and writes it.

alter table "user" add column "timeZone" text;
