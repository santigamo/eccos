import { type AuthCopy, en } from "../../../../messages/auth/en";

/**
 * Shared inline form validators for the auth/workspace forms (machine-voice
 * error copy, applied on submit, cleared on change). Pure functions: each
 * returns the error message (in the messages it is given, English by default)
 * or null when the value is valid.
 */

type Validation = AuthCopy["validation"];

const EMAIL_RE = /.+@.+\..+/;
export const PASSWORD_MIN_LENGTH = 10;

export function validateEmail(email: string, m: Validation = en.validation): string | null {
  const value = email.trim();
  if (!value) return m.enterEmail;
  if (!EMAIL_RE.test(value)) return m.validEmail;
  return null;
}

export function validatePassword(password: string, m: Validation = en.validation): string | null {
  if (!password) return m.enterPassword;
  if (password.length < PASSWORD_MIN_LENGTH) return m.passwordShort(PASSWORD_MIN_LENGTH);
  return null;
}

export function validateName(name: string, m: Validation = en.validation): string | null {
  return name.trim() ? null : m.enterName;
}

export function validateWorkspaceName(name: string, m: Validation = en.validation): string | null {
  return name.trim() ? null : m.enterWorkspaceName;
}
