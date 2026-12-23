/** What follows the number of a person's phone; a group or an account without a phone has another. */
const PHONE_END = "\x15\x02\x00";

/**
 * The customer's number that Meta encodes in a message id: base64 of 0x1c 0x18, the number's
 * length, its digits and `PHONE_END`. Meta does not document it, so an id built any other way is null.
 */
export function numberInMessageId(id: string | null): string | null {
  if (!id?.startsWith("wamid.")) return null;
  let bytes: string;
  try {
    bytes = atob(id.slice("wamid.".length).replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
  const end = 3 + bytes.charCodeAt(2);
  const digits = bytes.slice(3, end);
  return bytes.startsWith("\x1c\x18") && bytes.startsWith(PHONE_END, end) && /^\d{5,15}$/.test(digits) ? digits : null;
}
