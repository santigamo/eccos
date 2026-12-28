// Where visits and sign-ups come from, read from Umami's anonymous events.

export interface UmamiEvent {
  id: string;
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

function bySession(events: UmamiEvent[]): Map<string, UmamiEvent[]> {
  return Map.groupBy(
    events.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt)),
    (event) => event.sessionId,
  );
}

const visitedSite = (session: UmamiEvent[]) => session.some((event) => PUBLIC_HOSTS.has(event.hostname));

/** What first brought the session, or where it began when nothing says. */
function channelOf(session: UmamiEvent[]): string {
  const from = session.map(source).find(Boolean);
  if (!from) return `unknown: ${visitedSite(session) ? "site" : "console"}`;
  return CHANNELS.find(([, pattern]) => pattern.test(from))?.[0] ?? from;
}

/** Visits and sign-ups by week, then channel. A session counts once, in the week it began. */
export function countChannels(events: UmamiEvent[]): Map<string, Map<string, ChannelCount>> {
  const weeks = new Map<string, Map<string, ChannelCount>>();
  for (const session of bySession(events).values()) {
    const first = session[0];
    if (!first || DATA_CENTERS.has(first.city ?? "")) continue;
    const visited = visitedSite(session);
    const signedUp = session.some((event) => event.eventName === "signup_submit");
    const returning = session.some((event) => event.eventName === "signin_submit" || event.eventName === "signed_in");
    if (!signedUp && (!visited || returning)) continue;

    const channel = channelOf(session);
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

export interface Account {
  createdAt: string;
  /** Created with Google rather than the form. */
  google: boolean;
  verified: boolean;
  connected: boolean;
  paying: boolean;
}

export interface AccountCount {
  accounts: number;
  verified: number;
  connected: number;
  paying: number;
}

const CLOCK_SKEW_MS = 20_000;
/** The form creates the account at once; Google's own screens come first. */
const FORM_MS = 30_000;
const GOOGLE_MS = 3 * 60_000;

/**
 * New accounts by the channel of the session that signed up, matched by time and method.
 * `googleSubmits` holds the ids of the submits made with Google, which also creates accounts from
 * the sign-in page. Several sessions for an account, or accounts for a submit, is `unmatched`.
 */
export function countAccounts(
  events: UmamiEvent[],
  accounts: Account[],
  googleSubmits: ReadonlySet<string>,
): Map<string, AccountCount> {
  const sessions = bySession(events);
  const formSubmits = events.filter((event) => event.eventName === "signup_submit" && !googleSubmits.has(event.id));
  const viaGoogle = events.filter((event) => googleSubmits.has(event.id));

  const matches = accounts.map((account) => {
    const created = Date.parse(account.createdAt);
    const submits = (account.google ? viaGoogle : formSubmits).filter((event) => {
      const before = created - Date.parse(event.createdAt);
      return before >= -CLOCK_SKEW_MS && before <= (account.google ? GOOGLE_MS : FORM_MS);
    });
    const oneSession = new Set(submits.map((event) => event.sessionId)).size === 1;
    const distance = (event: UmamiEvent) => Math.abs(created - Date.parse(event.createdAt));
    const submit = submits.toSorted((a, b) => distance(a) - distance(b))[0];
    return { account, submit: oneSession ? submit : undefined };
  });

  const channels = new Map<string, AccountCount>();
  for (const { account, submit } of matches) {
    const shared = matches.filter((match) => match.submit === submit).length > 1;
    const before = submit && !shared ? sessions.get(submit.sessionId)?.filter((e) => e.createdAt <= submit.createdAt) : undefined;
    const channel = before ? channelOf(before) : "unmatched";
    const count = channels.get(channel) ?? { accounts: 0, verified: 0, connected: 0, paying: 0 };
    channels.set(channel, count);
    count.accounts++;
    if (account.verified) count.verified++;
    if (account.connected) count.connected++;
    if (account.paying) count.paying++;
  }
  return channels;
}
