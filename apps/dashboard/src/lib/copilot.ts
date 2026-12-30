import { clientGeneration, onClientReset } from "../hooks/client-state";
import type { Locale } from "../i18n/locales";
import { type CopilotWidget, getCopilotWidget } from "../server/copilot-widget";

/** Browser side of the Avisso widget: load it once, identify, hand it host tokens, reset it. */

export const COPILOT_TOKEN_API = "/api/copilot/token";
/** The workspace the page shows: the mint refuses when the session's is another. */
export const SHOWN_WORKSPACE_HEADER = "x-eccos-workspace";

/** The loader's API (Avisso #11): `onReady` reports whether the copilot can open, on every change. */
interface AvissoApi {
  identify(identify: CopilotWidget["identify"]): void;
  copilot(options: {
    getHostToken: () => Promise<string>;
    locale?: string;
    onReady?: (state: { copilot: boolean }) => void;
  }): void;
  open(options?: { copilot?: boolean }): void;
  reset(): void;
}

declare global {
  interface Window {
    Avisso?: AvissoApi;
  }
}

const AVISSO_LOCALES: Record<Locale, string> = { en: "en", es: "es-ES", it: "it-IT", pt: "pt-BR" };

/** The codes the loader tells apart; anything else reads as `failed`. */
export type HostTokenCode = "quota_exceeded" | "forbidden" | "no_account" | "step_up_required" | "failed";
const PASSED: readonly string[] = ["quota_exceeded", "forbidden", "no_account"];

/** The mint's refusal as the loader's code: another 403 (no membership, no workspace) is `forbidden`. */
export function hostTokenCode(status: number, error: unknown): HostTokenCode {
  if (typeof error === "string" && PASSED.includes(error)) return error as HostTokenCode;
  return status === 403 ? "forbidden" : "failed";
}

/** A refused mint, carrying the loader's `code`. */
export class CopilotTokenError extends Error {
  constructor(readonly code: HostTokenCode) {
    super(`copilot_token_${code}`);
    this.name = "CopilotTokenError";
  }
}

/**
 * `getHostToken` for `Avisso.copilot`: the token, or a rejection whose `code` the loader shows
 * (`hostTokenCode`). The token itself is never logged.
 */
export async function getHostToken(workspace: string | null, fetcher: typeof fetch = fetch): Promise<string> {
  let response: Response;
  try {
    response = await fetcher(COPILOT_TOKEN_API, {
      method: "POST",
      credentials: "same-origin",
      headers: { accept: "application/json", ...(workspace ? { [SHOWN_WORKSPACE_HEADER]: workspace } : {}) },
    });
  } catch {
    throw new CopilotTokenError("failed");
  }
  const body = (await response.json().catch(() => null)) as { token?: unknown; error?: unknown } | null;
  if (response.ok && typeof body?.token === "string" && body.token) return body.token;
  throw new CopilotTokenError(response.ok ? "failed" : hostTokenCode(response.status, body?.error));
}

let widgetRead: Promise<CopilotWidget | null> | undefined;
let script: HTMLScriptElement | null = null;
let loaded = false;
let ready = false;
let locale: Locale = "en";
let shownWorkspace: string | null = null;
const listeners = new Set<() => void>();

const avisso = () => (typeof window === "undefined" ? undefined : window.Avisso);

function setReady(next: boolean) {
  ready = next;
  for (const listener of listeners) listener();
}

function setOptions() {
  avisso()?.copilot({
    getHostToken: () => getHostToken(shownWorkspace),
    locale: AVISSO_LOCALES[locale],
    onReady: ({ copilot }) => {
      if (copilot !== ready) setReady(copilot);
    },
  });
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
 * a later call only changes the copilot's language. The entry points show only while the loader's
 * `onReady` last said the copilot can open: a loader without it (before Avisso #11) shows none.
 */
export function startCopilot(widget: CopilotWidget, next: Locale, workspace: string | null): void {
  locale = next;
  shownWorkspace = workspace;
  if (script) {
    if (loaded) setOptions();
    return;
  }
  script = document.createElement("script");
  script.src = widget.scriptUrl;
  script.async = true;
  script.dataset.websiteToken = widget.websiteToken;
  // A reset while the loader downloads (sign-out, a switch) means this user is no longer the one to identify.
  const generation = clientGeneration();
  script.addEventListener("load", () => {
    const api = avisso();
    if (!api || clientGeneration() !== generation) return;
    loaded = true;
    setOptions();
    api.identify(widget.identify);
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

/** Straight into the copilot; the loader falls back to its home view when the copilot is not available. */
export function openCopilot(): void {
  avisso()?.open({ copilot: true });
}

/** The loader's `onReady` last reported the copilot available, and its API is on the page. */
export const copilotReady = (): boolean => ready && avisso() !== undefined;

export function onCopilotReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tests only: back to a document that never loaded the widget. */
export function resetCopilotModule(): void {
  widgetRead = undefined;
  script = null;
  loaded = false;
  ready = false;
}
