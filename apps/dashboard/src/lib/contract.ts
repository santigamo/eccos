import type { Locale } from "../i18n/locales";

/** The contract in the deployment's configuration (docs/deployment.md#contract). Pure: the production preflight reads it too. */
export interface ContractTerms {
  version: string;
  urls: { en: string; es: string };
  /** 00:00 UTC of the day it applies from, in epoch milliseconds. */
  appliesFrom: number;
}

export interface ContractVars {
  CONTRACT_VERSION?: unknown;
  CONTRACT_URL_EN?: unknown;
  CONTRACT_URL_ES?: unknown;
  CONTRACT_APPLIES_FROM?: unknown;
}

/** Longest version the server functions take back from the browser. */
export const MAX_VERSION_LENGTH = 128;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function httpsUrl(value: unknown): string | null {
  const url = text(value);
  return URL.canParse(url) && new URL(url).protocol === "https:" ? url : null;
}

/** `YYYY-MM-DD` as 00:00 UTC; null for any other shape or a day that does not exist. */
function utcDay(value: unknown): number | null {
  const day = text(value);
  const at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : Number.NaN;
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(day) ? at : null;
}

/** Null (off) without a version, and with one whose URLs or date are not valid: a bad configuration never blocks anyone. */
export function contractTerms(vars: ContractVars): ContractTerms | null {
  const version = text(vars.CONTRACT_VERSION);
  const en = httpsUrl(vars.CONTRACT_URL_EN);
  const es = httpsUrl(vars.CONTRACT_URL_ES);
  const appliesFrom = utcDay(vars.CONTRACT_APPLIES_FROM);
  if (!version || version.length > MAX_VERSION_LENGTH || !en || !es || appliesFrom === null) return null;
  return { version, urls: { en, es }, appliesFrom };
}

/** The contract is published in English and Spanish; the other languages read the English one. */
export const contractUrl = (terms: ContractTerms, locale: Locale): string => (locale === "es" ? terms.urls.es : terms.urls.en);

/** Pages the dialog never covers: its own ways out, the approval page agents use, and the pages an email link opens. */
export const CONTRACT_FREE_PATHS: ReadonlySet<string> = new Set([
  "/api-keys",
  "/billing",
  "/agents/approve",
  "/invitations",
  "/reset-password",
]);

const closedKey = (organizationId: string, version: string) => `eccos:contract-closed:${organizationId}:${version}`;

/** Closed in this visit (the tab's session), before the contract applies. */
export function contractClosed(organizationId: string, version: string): boolean {
  try {
    return window.sessionStorage.getItem(closedKey(organizationId, version)) === "1";
  } catch {
    return false;
  }
}

export function markContractClosed(organizationId: string, version: string): void {
  try {
    window.sessionStorage.setItem(closedKey(organizationId, version), "1");
  } catch {
    // Blocked storage: it asks again on the next load.
  }
}
