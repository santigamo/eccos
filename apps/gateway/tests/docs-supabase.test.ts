import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const page = (name: string) =>
  readFileSync(new URL(`../../docs/src/content/docs/${name}.md`, import.meta.url), "utf8");
const guide = page("supabase");

/** The body of `verifyEccos` in its WebCrypto form, whatever its signature line says. */
const verifier = (md: string) => md.match(/async function verifyEccos\(rawBody: string[\s\S]*?\n}\n/)?.[0];

test("the Supabase guide verifies signatures with the webhooks page's code", () => {
  expect(verifier(guide)).toBeTruthy();
  expect(verifier(guide)).toBe(verifier(page("webhooks")));
});

test("the Supabase guide stores every message and status event the reference documents", () => {
  // Each message type is documented under a heading that names it. `scheduled_failed` is not a message.
  const headings = page("event-reference").match(/^## `.+$/gm) ?? [];
  const documented = new Set(headings.flatMap((h) => [...h.split(":")[0].matchAll(/`(\w+)`/g)].map((m) => m[1])));
  documented.delete("scheduled_failed");
  const statuses = ["sent", "delivered", "read", "failed"];
  const stored = [...guide.matchAll(/e ->> 'type' in \(([^)]+)\) then/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((n) => n[1]));
  expect(documented.size).toBe(5);
  expect(stored.sort()).toEqual([...new Set([...documented, ...statuses])].sort());
});
