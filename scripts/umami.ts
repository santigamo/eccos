import type { UmamiEvent } from "./channels.ts";

const UMAMI_URL = process.env.UMAMI_URL ?? "https://analytics.imsanti.dev";
const WEBSITE_ID = process.env.UMAMI_WEBSITE_ID ?? "907a5d9e-193a-43d7-a84e-cc73aba4df99";
const PAGE_SIZE = 500;
const PARALLEL = 4;

/** The Monday (UTC) that starts a report of `weeks` weeks, this one included. */
export function weeksAgo(weeks = "8"): Date {
  const count = Number(weeks);
  if (!Number.isInteger(count) || count < 1) throw new Error("weeks must be a whole number from 1");
  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) - 7 * (count - 1));
  return monday;
}

async function umami<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${UMAMI_URL}/api${path}`, { ...init, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Umami answered ${response.status} to ${path.split("?")[0]}`);
  return (await response.json()) as T;
}

/** Every event of the site, the docs and the console since `start`. */
export async function umamiEvents(start: Date): Promise<UmamiEvent[]> {
  const { UMAMI_USER, UMAMI_PASS } = process.env;
  if (!UMAMI_USER || !UMAMI_PASS) throw new Error("Set UMAMI_USER and UMAMI_PASS");
  const { token } = await umami<{ token: string }>("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: UMAMI_USER, password: UMAMI_PASS }),
  });

  const endAt = Date.now();
  const eventsPage = (page: number) => {
    const query = new URLSearchParams({
      startAt: String(start.getTime()),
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
  return events;
}
