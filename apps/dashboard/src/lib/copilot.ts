import { onClientReset } from "../hooks/client-state";
import type { Locale } from "../i18n/locales";
import type { CopilotWidget } from "../server/copilot-widget";

/** Browser side of the Avisso widget: load it once, identify, hand it host tokens, reset it. */

export const COPILOT_TOKEN_API = "/api/copilot/token";

interface AvissoApi {
  identify(identify: CopilotWidget["identify"]): void;
  copilot(options: { getHostToken: () => Promise<string>; locale?: string }): void;
  open(): void;
  reset(): void;
}

declare global {
  interface Window {
    Avisso?: AvissoApi;
  }
}

const AVISSO_LOCALES: Record<Locale, string> = { en: "en", es: "es-ES", it: "it-IT", pt: "pt-BR" };

/** A refused mint: `quota_exceeded`, `no_account`, `forbidden`, `too_many`, `unauthorized`, or `failed`. */
export class CopilotTokenError extends Error {
  constructor(readonly code: string) {
    super(`copilot_token_${code}`);
    this.name = "CopilotTokenError";
  }
}

/**
 * `getHostToken` for `Avisso.copilot`: the token, or a rejection carrying the console's code
 * (the loader turns any rejection into `failed`). The token itself is never logged.
 */
export async function getHostToken(fetcher: typeof fetch = fetch): Promise<string> {
  const response = await fetcher(COPILOT_TOKEN_API, {
    method: "POST",
    credentials: "same-origin",
    headers: { accept: "application/json" },
  });
  const body = (await response.json().catch(() => null)) as { token?: unknown; error?: unknown } | null;
  if (response.ok && typeof body?.token === "string" && body.token) return body.token;
  throw new CopilotTokenError(typeof body?.error === "string" ? body.error : "failed");
}

let script: HTMLScriptElement | null = null;
let ready = false;
let locale: Locale = "en";
const listeners = new Set<() => void>();

const avisso = () => (typeof window === "undefined" ? undefined : window.Avisso);

function setOptions() {
  avisso()?.copilot({ getHostToken: () => getHostToken(), locale: AVISSO_LOCALES[locale] });
}

/**
 * Loads the widget once per document, then identifies the user and sets the copilot's options;
 * a later call only changes the copilot's language. Sign-out and a workspace switch reset it.
 */
export function startCopilot(widget: CopilotWidget, next: Locale): void {
  locale = next;
  if (script) {
    if (ready) setOptions();
    return;
  }
  script = document.createElement("script");
  script.src = widget.scriptUrl;
  script.async = true;
  script.dataset.websiteToken = widget.websiteToken;
  script.addEventListener("load", () => {
    const api = avisso();
    if (!api) return;
    api.identify(widget.identify);
    setOptions();
    ready = true;
    for (const listener of listeners) listener();
  });
  document.head.appendChild(script);
  onClientReset(resetCopilot);
}

/** Forgets the Avisso contact and ends its copilot sessions: the next principal starts anonymous. */
export function resetCopilot(): void {
  avisso()?.reset();
}

export function openCopilot(): void {
  avisso()?.open();
}

/** The loader ran and its API is on the page. */
export const copilotReady = (): boolean => ready && avisso() !== undefined;

export function onCopilotReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
