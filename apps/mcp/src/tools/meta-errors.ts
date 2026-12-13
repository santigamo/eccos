/**
 * Meta's titles for the error codes a send or a `failed` status commonly carries. Meta's own
 * message and details can echo a template's parameters, a media URL or text, so an agent gets
 * one of these static titles, or none.
 */
const TITLES: Record<string, string> = {
  "368": "Temporarily blocked for policy violations",
  "130429": "Rate limit hit",
  "131000": "Something went wrong",
  "131005": "Access denied",
  "131008": "Required parameter is missing",
  "131009": "Parameter value is not valid",
  "131026": "Message undeliverable",
  "131030": "Recipient phone number not in allowed list",
  "131031": "Account has been locked",
  "131042": "Business eligibility payment issue",
  "131047": "Re-engagement message",
  "131049": "Not delivered to maintain healthy ecosystem engagement",
  "131050": "Customer stopped marketing messages",
  "131051": "Unsupported message type",
  "131053": "Media upload error",
  "131056": "Too many messages to this customer",
  "132000": "Template parameter count mismatch",
  "132001": "Template does not exist",
  "132015": "Template is paused",
  "132016": "Template is disabled",
  "133010": "Phone number not registered",
};

export const metaErrorTitle = (code: string | null): string | null =>
  code !== null && Object.hasOwn(TITLES, code) ? (TITLES[code] ?? null) : null;
