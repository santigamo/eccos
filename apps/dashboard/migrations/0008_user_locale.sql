-- The language a user last chose in the console (en, es, it or pt). Their mail is written
-- in it when the request says none: the funnel emails, which no request triggers.
-- Null until the first sign-up, sign-in or language switch that carries one.
-- Apply BEFORE deploying the code that reads and writes it.

alter table "user" add column "locale" text;
