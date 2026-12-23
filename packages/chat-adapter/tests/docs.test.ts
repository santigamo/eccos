import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

/** The channel file a reader copies into their agent. */
const channel = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8").match(/```ts\n(import \{ createEccosAdapter[\s\S]*?)```/)?.[1];

test("the docs' eve page shows the README's channel file", () => {
  const readme = channel("../README.md");
  expect(readme).toContain("chatSdkChannel(");
  expect(channel("../../../apps/docs/src/content/docs/eve.md")).toBe(readme);
});
