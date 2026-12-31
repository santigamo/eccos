import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { withSecurityHeaders } from "../src/server/security-headers";

test("no other site can frame the console, and a route's own policy and cookies stay", async () => {
  const headers = new Headers({ "content-security-policy": "default-src 'none'; sandbox" });
  headers.append("set-cookie", "a=1");
  headers.append("set-cookie", "b=2");
  const media = withSecurityHeaders(new Response("body", { status: 206, headers }));
  expect(media.status).toBe(206);
  expect(await media.text()).toBe("body");
  expect(media.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
  expect(media.headers.getSetCookie()).toEqual(["a=1", "b=2"]);

  const redirect = withSecurityHeaders(Response.redirect("https://app.test/signin", 302));
  expect(redirect.headers.get("location")).toBe("https://app.test/signin");
  expect(redirect.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(redirect.headers.get("x-frame-options")).toBe("DENY");
  expect(redirect.headers.get("x-content-type-options")).toBe("nosniff");
  expect(redirect.headers.get("strict-transport-security")).toBe("max-age=31536000");
});

test("the server entry sends every response through them", () => {
  const entry = readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
  expect(entry).toContain("withSecurityHeaders(await handleFetch(request, opts))");
  expect(entry.match(/createServerEntry\(\{/g)).toHaveLength(1);
});
