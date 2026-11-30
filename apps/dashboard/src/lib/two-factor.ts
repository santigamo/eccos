import { type TwoFactorCopy, en } from "../messages/two-factor/en";

type Errors = TwoFactorCopy["errors"];

/** Too many wrong codes. `minutes` is the server's own wait, when it said. */
export const lockedMessage = (minutes?: number, m: Errors = en.errors): string => m.locked(minutes);

/** Bounded copy per two-factor refusal: never the provider's raw message. */
export function twoFactorErrorMessage(code: string | undefined, m: Errors = en.errors): string {
  switch (code) {
    case "INVALID_PASSWORD":
      return m.wrongPassword;
    case "INVALID_TWO_FACTOR_COOKIE":
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
      return m.expired;
    case "ACCOUNT_TEMPORARILY_LOCKED":
      return m.locked();
    default:
      return m.wrongCode;
  }
}

/** The secret inside an `otpauth://` URI, for typing into an app that cannot scan. */
export function totpSecret(totpURI: string): string {
  try {
    return new URL(totpURI).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}
