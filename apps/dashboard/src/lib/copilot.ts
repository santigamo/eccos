import { onClientReset } from "../hooks/client-state";
import type { Locale } from "../i18n/locales";
import { type CopilotWidget, getCopilotWidget } from "../server/copilot-widget";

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
  let response: Response;
  try {
    response = await fetcher(COPILOT_TOKEN_API, {
      method: "POST",
      credentials: "same-origin",
      headers: { accept: "application/json" },
    });
  } catch {
    throw new CopilotTokenError("failed");
  }
  const body = (await response.json().catch(() => null)) as { token?: unknown; error?: unknown } | null;
  if (response.ok && typeof body?.token === "string" && body.token) return body.token;
  throw new CopilotTokenError(typeof body?.error === "string" ? body.error : "failed");
}

let widgetRead: Promise<CopilotWidget | null> | undefined;
let script: HTMLScriptElement | null = null;
let ready = false;
let locale: Locale = "en";
const listeners = new Set<() => void>();

const avisso = () => (typeof window === "undefined" ? undefined : window.Avisso);

function setReady(next: boolean) {
  ready = next;
  for (const listener of listeners) listener();
}

function setOptions() {
  avisso()?.copilot({ getHostToken: () => getHostToken(), locale: AVISSO_LOCALES[locale] });
}

/** The widget's settings, read once per document in the browser; a failed read is asked again. */
export function loadCopilotWidget(): Promise<CopilotWidget | null> {
  if (typeof window === "undefined") return getCopilotWidget().catch(() => null);
  widgetRead ??= getCopilotWidget().catch(() => {
    widgetRead = undefined;
    return null;
  });
  return widgetRead;
}

/**
 * Loads the widget once per document, then identifies the user and sets the copilot's options;
 * a later call only changes the copilot's language.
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
    setReady(true);
  });
  document.head.appendChild(script);
}

/**
 * Forgets the Avisso contact and ends its copilot sessions, so the next principal starts
 * anonymous; the entry points hide until a new document loads the widget again.
 */
export function resetCopilot(): void {
  avisso()?.reset();
  widgetRead = undefined;
  if (ready) setReady(false);
}

onClientReset(resetCopilot);

export function openCopilot(): void {
  avisso()?.open();
}

/** The loader ran and its API is on the page. */
export const copilotReady = (): boolean => ready && avisso() !== undefined;

export function onCopilotReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tests only: back to a document that never loaded the widget. */
export function resetCopilotModule(): void {
  widgetRead = undefined;
  script = null;
  ready = false;
}
