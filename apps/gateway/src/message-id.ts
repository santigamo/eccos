/**
 * The customer's number that Meta encodes in a message id: base64 of 0x1c 0x18, the number's
 * length and its digits. Meta does not document it, so an id built any other way is null.
 */
export function numberInMessageId(id: string | null): string | null {
  if (!id?.startsWith("wamid.")) return null;
  let bytes: string;
  try {
    bytes = atob(id.slice("wamid.".length));
  } catch {
    return null;
  }
  if (!bytes.startsWith("\x1c\x18")) return null;
  const length = bytes.charCodeAt(2);
  const digits = bytes.slice(3, 3 + length);
  return digits.length === length && /^\d{5,}$/.test(digits) ? digits : null;
}
