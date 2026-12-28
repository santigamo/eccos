// Where visits and sign-ups come from, read from Umami's anonymous events.

export interface UmamiEvent {
  sessionId: string;
  createdAt: string;
  hostname: string;
  urlQuery: string | null;
  referrerDomain: string | null;
  eventName: string | null;
  city: string | null;
}

export interface ChannelCount {
  visits: number;
  signups: number;
}

/** Towns that are a data center: their visits are bots. */
const DATA_CENTERS = new Set(["Council Bluffs", "Ashburn", "Boardman", "Red Oak", "Jeffries Point", "Falkenstein", "Lauterbourg"]);
const PUBLIC_HOSTS = new Set(["eccos.chat", "www.eccos.chat", "docs.eccos.chat"]);
/** Steps of our own sign-up and checkout, never where someone found us. */
const OWN_STEPS = /(^|\.)(eccos\.chat|creem\.io)$|^accounts\.google\./;

const CHANNELS: [string, RegExp][] = [
  ["ChatGPT", /(^|\.)(chatgpt|openai)\.com$/],
  ["other AI", /(^|\.)(perplexity\.ai|claude\.ai|meta\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/],
  ["search", /^((www|cn)\.)?(google\.[a-z.]+|bing\.com)$|(^|\.)(duckduckgo\.com|search\.brave\.com|ecosia\.org|search\.yahoo\.com|qwant\.com)$/],
  ["X", /^(t\.co|x|twitter)$|(^|\.)(x|twitter)\.com$/],
  ["GitHub", /^(github\.com|github)$/],
];

function source(event: UmamiEvent): string | undefined {
  const utm = new URLSearchParams(event.urlQuery?.toLowerCase()).get("utm_source") ?? "";
  return [utm, event.referrerDomain?.toLowerCase() ?? ""].find((s) => s && !OWN_STEPS.test(s));
}

/** The Monday (UTC) of the event's week. */
function week(createdAt: string): string {
  const day = new Date(createdAt);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** Visits and sign-ups by week, then channel. A session counts once, in the week it began. */
export function countChannels(events: UmamiEvent[]): Map<string, Map<string, ChannelCount>> {
  const sessions = Map.groupBy(
    events.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt)),
    (event) => event.sessionId,
  );
  const weeks = new Map<string, Map<string, ChannelCount>>();
  for (const session of sessions.values()) {
    const first = session[0];
    if (!first || DATA_CENTERS.has(first.city ?? "")) continue;
    const visited = session.some((event) => PUBLIC_HOSTS.has(event.hostname));
    const signedUp = session.some((event) => event.eventName === "signup_submit");
    const returning = session.some((event) => event.eventName === "signin_submit" || event.eventName === "signed_in");
    if (!signedUp && (!visited || returning)) continue;

    const from = session.map(source).find(Boolean);
    const channel = from
      ? (CHANNELS.find(([, pattern]) => pattern.test(from))?.[0] ?? from)
      : `unknown: ${visited ? "site" : "console"}`;
    const key = week(first.createdAt);
    const channels = weeks.get(key) ?? new Map<string, ChannelCount>();
    weeks.set(key, channels);
    const count = channels.get(channel) ?? { visits: 0, signups: 0 };
    channels.set(channel, count);
    if (visited) count.visits++;
    if (signedUp) count.signups++;
  }
  return weeks;
}
