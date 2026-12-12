/** A platform's return origin: exactly `https://host[:port]`, no path and no credentials. Null when `value` is not one. */
export function parseReturnOrigin(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length > 300) return null;
  try {
    const { protocol, origin } = new URL(trimmed);
    return protocol === "https:" && origin === trimmed ? origin : null;
  } catch {
    return null;
  }
}
