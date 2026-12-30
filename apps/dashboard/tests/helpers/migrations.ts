import type { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../migrations/", import.meta.url);

/** The console's own table, for a schema Better Auth's getMigrations built. */
export function applyAgentElevation(db: Database): void {
  for (const file of ["0009_agent_elevation.sql", "0013_agent_approve_once.sql"]) db.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
}

/** The console's own table, for a schema Better Auth's getMigrations built. */
export function applyContractAcceptance(db: Database): void {
  db.exec(readFileSync(new URL("0012_contract_acceptance.sql", MIGRATIONS), "utf8"));
}

/** The shipped D1 migrations, in order, with foreign keys enforced as D1 enforces them. */
export function applyShippedMigrations(db: Database): void {
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
  }
}
