import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";
import { membersWithoutTwoFactor } from "../src/server/two-factor-members";
import { withD1Statements } from "./helpers/d1-statements";
import { applyShippedMigrations } from "./helpers/migrations";

/** Which members of a workspace have no two-factor, against the shipped schema. */

let db: Database;

beforeEach(() => {
  db = withD1Statements(new Database(":memory:"));
  applyShippedMigrations(db);
  for (const id of ["org-a", "org-b"]) {
    db.query(`INSERT INTO "organization" ("id", "name", "slug", "createdAt") VALUES (?, ?, ?, 1)`).run(id, id, id);
  }
});

function member(organizationId: string, name: string, twoFactorEnabled: number | null) {
  db.query(`INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "twoFactorEnabled") VALUES (?, ?, ?, 1, 1, 1, ?)`).run(
    name,
    name,
    `${name}@example.com`,
    twoFactorEnabled,
  );
  db.query(`INSERT INTO "member" ("id", "organizationId", "userId", "role", "createdAt") VALUES (?, ?, ?, 'viewer', 1)`).run(`m-${name}`, organizationId, name);
}

test("lists who never set it up or turned it off, in this workspace only", async () => {
  member("org-a", "never", null);
  member("org-a", "off", 0);
  member("org-a", "on", 1);
  member("org-b", "elsewhere", null);
  expect(await membersWithoutTwoFactor(db as unknown as D1Database, "org-a")).toEqual([
    { id: "m-never", name: "never", email: "never@example.com" },
    { id: "m-off", name: "off", email: "off@example.com" },
  ]);
});
