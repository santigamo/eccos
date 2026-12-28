#!/usr/bin/env node
// Which channels bring visits and sign-ups, by week (docs/operations.md#channels). Read-only.
//   bun run ops:channels [-- weeks]
import { type ChannelCount, countChannels } from "./channels.ts";
import { umamiEvents, weeksAgo } from "./umami.ts";

const weeks = [...countChannels(await umamiEvents(weeksAgo(process.argv[2])))].sort(([a], [b]) => a.localeCompare(b));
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
