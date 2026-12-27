import { expect, test } from "bun:test";
import { isSubscriberUrl, validateSubscriberUrl } from "../src/subscriber-url";

test.each([
  "",
  "subscriber.example/hook",
  "http://subscriber.example/hook",
  "ftp://subscriber.example/hook",
  "https://user:password@subscriber.example/hook",
  "https://localhost/hook",
  "https://printer.local/hook",
  "https://127.0.0.1/hook",
  "https://127.0.0.010/hook",
  "https://2130706433/hook",
  "https://[::1]/hook",
  "https://[::ffff:127.0.0.1]/hook",
  "https://[fc00::1]/hook",
  "https://[fe80::1]/hook",
  "https://192.0.0.1/hook",
  "https://198.18.0.1/hook",
  "https://224.0.0.1/hook",
  "https://8.8.8.8/hook",
  // Part of an address, pasted.
  "https://my-assistant",
  "https://my-assistant./hook",
  "https://my-assistant../hook",
  "https://.my-assistant/hook",
  "https://my-assistant:8443/hook",
  "https://my-assistant.123/hook",
])("refuses %p", (url) => {
  expect(() => validateSubscriberUrl(url)).toThrow(/invalid subscriber URL/);
  expect(isSubscriberUrl(url)).toBe(false);
});

test.each([
  "https://subscriber.example/hook",
  "https://subscriber.example.:8443/hook?a=1",
  "https://fc.example/hook",
  "https://xn--espaa-rta.example/hook",
  "https://[2606:4700::1111]/hook",
])("takes %p", (url) => {
  expect(validateSubscriberUrl(` ${url} `)).toBe(url);
  expect(isSubscriberUrl(url)).toBe(true);
});
