#!/usr/bin/env node
// Which channels bring visits and sign-ups, by week (docs/operations.md#channels). Read-only.
//   bun run ops:channels [-- weeks]
import { type ChannelCount, countChannels, type UmamiEvent } from "./channels.ts";

const { UMAMI_USER, UMAMI_PASS } = process.env;
const UMAMI_URL = process.env.UMAMI_URL ?? "https://analytics.imsanti.dev";
const WEBSITE_ID = process.env.UMAMI_WEBSITE_ID ?? "907a5d9e-193a-43d7-a84e-cc73aba4df99";
const PAGE_SIZE = 500;
const PARALLEL = 4;

const weekCount = Number(process.argv[2] ?? 8);
if (!Number.isInteger(weekCount) || weekCount < 1) throw new Error("weeks must be a whole number from 1");
if (!UMAMI_USER || !UMAMI_PASS) throw new Error("Set UMAMI_USER and UMAMI_PASS");

async function umami<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${UMAMI_URL}/api${path}`, { ...init, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Umami answered ${response.status} to ${path.split("?")[0]}`);
  return (await response.json()) as T;
}

const { token } = await umami<{ token: string }>("/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ username: UMAMI_USER, password: UMAMI_PASS }),
});

const endAt = Date.now();
const monday = new Date(endAt);
monday.setUTCHours(0, 0, 0, 0);
monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) - 7 * (weekCount - 1));

const eventsPage = (page: number) => {
  const query = new URLSearchParams({
    startAt: String(monday.getTime()),
    endAt: String(endAt),
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  return umami<{ data: UmamiEvent[]; count: number; pageSize: number }>(`/websites/${WEBSITE_ID}/events?${query}`, {
    headers: { authorization: `Bearer ${token}` },
  });
};

const first = await eventsPage(1);
const events = first.data;
const pages = Math.ceil(first.count / (first.pageSize || PAGE_SIZE));
for (let page = 2; page <= pages; page += PARALLEL) {
  const batch = Array.from({ length: Math.min(PARALLEL, pages - page + 1) }, (_, i) => eventsPage(page + i));
  for (const { data } of await Promise.all(batch)) events.push(...data);
}

const weeks = [...countChannels(events)].sort(([a], [b]) => a.localeCompare(b));
const totals = new Map<string, ChannelCount>();
for (const [, channels] of weeks) {
  for (const [channel, { visits, signups }] of channels) {
    const total = totals.get(channel) ?? { visits: 0, signups: 0 };
    totals.set(channel, { visits: total.visits + visits, signups: total.signups + signups });
  }
}

const cell = (count: ChannelCount | undefined) => (count ? `${count.visits}/${count.signups}` : "");
console.table(
  Object.fromEntries(
    [...totals]
      .sort(([, a], [, b]) => b.signups - a.signups || b.visits - a.visits)
      .map(([channel, total]) => [
        channel,
        { ...Object.fromEntries(weeks.map(([week, channels]) => [week.slice(5), cell(channels.get(channel))])), total: cell(total) },
      ]),
  ),
);
console.log("visits/sign-ups by week (Monday, UTC). Sessions, not people; a sign-up is a form sent, not a verified account.");
