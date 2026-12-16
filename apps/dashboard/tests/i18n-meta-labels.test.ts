import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Spanish names Meta's business portfolio the way Meta's own UI does: «portfolio comercial». */
const MESSAGES = join(import.meta.dir, "../src/messages");

test("Spanish catalogs say portfolio, never porfolio", () => {
  for (const area of readdirSync(MESSAGES)) {
    const file = join(MESSAGES, area, "es.ts");
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    expect({ file, porfolio: /porfolio/i.test(text), empresarial: /portfolios? empresarial/i.test(text) }).toEqual({
      file,
      porfolio: false,
      empresarial: false,
    });
  }
});
