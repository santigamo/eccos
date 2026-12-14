/** A platform's own id for a WABA: 1-128 printable ASCII characters, surrounding spaces trimmed. */
const REFERENCE = /^[\x20-\x7E]{1,128}$/;

export function parseWabaReference(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const reference = value.trim();
  return REFERENCE.test(reference) ? reference : null;
}
