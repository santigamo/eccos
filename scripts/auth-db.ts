import { execFileSync } from "node:child_process";

/** Rows of a read-only query on the production auth D1. Needs apps/dashboard/wrangler.production.jsonc. */
export function authRows<T>(query: string): T[] {
  const config = new URL("../apps/dashboard/wrangler.production.jsonc", import.meta.url).pathname;
  const args = ["wrangler", "d1", "execute", "eccos-auth", "--remote", "-c", config, "--json", "--command", query];
  return JSON.parse(execFileSync("bunx", args, { encoding: "utf8" }))[0].results;
}
