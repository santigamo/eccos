const wallClocks = new Map<string, Intl.DateTimeFormat>();

const wallClock = (zone: string) => {
  let format = wallClocks.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    wallClocks.set(zone, format);
  }
  return format;
};

/**
 * Epoch ms as ISO 8601 in the person's zone with its offset ("2026-12-14T11:42:05.000+01:00"):
 * the exact instant, read on their clock. UTC ("…Z") when the zone is unknown.
 */
export function isoAt(ms: number, zone: string | null): string {
  if (!zone) return new Date(ms).toISOString();
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = wallClock(zone).formatToParts(ms);
  } catch {
    return new Date(ms).toISOString();
  }
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  const millis = ((ms % 1000) + 1000) % 1000;
  const wall = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"), millis);
  const offset = Math.round((wall - ms) / 60_000);
  const abs = Math.abs(offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${new Date(wall).toISOString().slice(0, 23)}${offset < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Epoch ms as an ISO time in the person's zone (`isoAt`), keeping null. */
export const isoTime = (ms: number | null, zone: string | null) => (ms === null ? null : isoAt(ms, zone));
