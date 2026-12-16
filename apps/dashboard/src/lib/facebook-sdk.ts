/**
 * Loading Meta's JavaScript SDK — the only third-party script in this console.
 *
 * ── WHY IT IS HERE AT ALL ───────────────────────────────────────────────────
 * Meta's coexistence requirements end with *"You must use Embedded Signup with
 * session logging"*, and session logging is a `message` listener on the window
 * that spawned the flow. A server-side OAuth redirect has no spawning window, so
 * it cannot satisfy that requirement by construction — and it also cannot carry
 * the `extras` object, which is documented only as an `FB.login()` option.
 *
 * ── WHAT THIS MEANS FOR THE CONSOLE ─────────────────────────────────────────
 * `https://connect.facebook.net/en_US/sdk.js` executes with full access to this
 * origin. There is no Content-Security-Policy anywhere in this repository, so
 * nothing constrains it; adding one is deliberately not part of this change,
 * but the exposure is real and is written down in docs/threat-model.md.
 *
 * The blast radius is kept as small as it can be without a CSP: the script is
 * loaded only on the one page that needs it, when the connect fork mounts (so
 * the click can call `FB.login` synchronously and keep its user activation) —
 * never as part of the base bundle, and never on a page that renders message
 * content or keys. If it fails to load for any reason (blocked, offline, an
 * extension), the caller falls back to the server-side redirect, which needs no
 * third-party script at all.
 */

/** The sliver of the SDK surface this console uses. */
export interface FacebookSdk {
  init(options: {
    appId: string;
    autoLogAppEvents: boolean;
    xfbml: boolean;
    version: string;
  }): void;
  login(
    callback: (response: { authResponse?: { code?: string } | null; status?: string }) => void,
    // Deliberately `object` rather than an index signature: the options are
    // built by `loginOptions()` in embedded-signup.ts, which is where their
    // exact v4 shape is pinned and tested.
    options: object,
  ): void;
}

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

const SDK_SRC = "https://connect.facebook.net/en_US/sdk.js";
/** Long enough for a cold CDN fetch, short enough that a blocked script does not
 * look like a hung button. */
const SDK_LOAD_TIMEOUT_MS = 8_000;

let loading: Promise<FacebookSdk> | null = null;
/** Meta's loader replaces `window.FB` once its bundle runs, so a reference
 * taken during loading can be a stale object whose `login` does nothing.
 * Each object is initialised once, and the click reads the current global. */
const initialised = new WeakSet<FacebookSdk>();
let settings: { appId: string; graphVersion: string } | null = null;
/** Which load is current, so a late failure of an old one cannot null a newer one. */
let loads = 0;

function initOnce(sdk: FacebookSdk): FacebookSdk {
  if (settings && !initialised.has(sdk)) {
    sdk.init({ appId: settings.appId, autoLogAppEvents: true, xfbml: true, version: settings.graphVersion });
    initialised.add(sdk);
  }
  return sdk;
}

/** The SDK object to call at click time: the current global, initialised. */
export function currentFacebookSdk(): FacebookSdk | null {
  return typeof window !== "undefined" && window.FB ? initOnce(window.FB) : null;
}

/**
 * Load and initialise the SDK once per page, resolving with the initialised
 * global. Rejects when the script cannot load or does not initialise in time —
 * the caller is expected to fall back rather than to surface an error, because
 * a working alternative path exists. A failed or timed-out tag is removed and
 * its handlers detached, so a retry is a clean reload.
 */
export function loadFacebookSdk(appId: string, graphVersion: string): Promise<FacebookSdk> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("the Facebook SDK needs a browser"));
  }
  // `autoLogAppEvents` is Meta's documented default for this flow; `xfbml`
  // parses their social plugins, of which this page renders none, but the
  // sample sets it and deviating buys nothing.
  settings = { appId, graphVersion };
  const init = initOnce;
  // Also covers a script that finished after an earlier call gave up.
  if (window.FB) return Promise.resolve(init(window.FB));
  if (loading) return loading;

  const mine = ++loads;
  const pending = new Promise<FacebookSdk>((resolve, reject) => {
    let done = false;
    const script =
      document.querySelector<HTMLScriptElement>(`script[src="${SDK_SRC}"]`) ?? document.createElement("script");
    const detach = () => {
      done = true;
      clearTimeout(timer);
      script.removeEventListener("load", settle);
      script.removeEventListener("error", onError);
    };
    const fail = (message: string) => {
      if (done) return;
      detach();
      script.remove();
      if (loads === mine) loading = null;
      reject(new Error(message));
    };
    const settle = () => {
      const sdk = window.FB;
      if (done || !sdk) return;
      detach();
      resolve(init(sdk));
    };
    const onError = () => fail("the Facebook SDK could not be loaded");
    const timer = setTimeout(() => fail("the Facebook SDK did not load"), SDK_LOAD_TIMEOUT_MS);

    // The SDK calls `fbAsyncInit` when it is ready; the `load` handler covers
    // the case where it was already present and the callback never fires.
    window.fbAsyncInit = settle;
    script.addEventListener("load", settle);
    script.addEventListener("error", onError);
    if (!script.isConnected) {
      script.src = SDK_SRC;
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      document.head.appendChild(script);
    }
  });
  loading = pending;
  return pending;
}

/**
 * Run `fn` (the `FB.login` call) and report what `window.open` did inside it:
 * a Window when the popup opened, `null` when the browser refused it, and
 * `undefined` when the SDK did not open a window synchronously at all.
 *
 * `FB.login` does not return its window and never calls back when the browser
 * blocks it, so this is the only reliable blocked-versus-opening signal. It
 * works because the popup must be spawned in the click's own task anyway.
 */
export function captureWindowOpen(
  fn: () => void,
  /** Called as soon as `window.open` returns, before the SDK sees the result. */
  onOpen?: (opened: Window | null) => void,
): Window | null | undefined {
  const original = window.open;
  let result: Window | null | undefined;
  window.open = ((...args: Parameters<typeof window.open>) => {
    result = original.apply(window, args);
    onOpen?.(result);
    return result;
  }) as typeof window.open;
  try {
    fn();
  } finally {
    window.open = original;
  }
  return result;
}

/** The window a message came from, then the top window it sits in: Meta may post from a frame inside its window. */
export function postingWindows(source: MessageEventSource | null): object[] {
  if (!source) return [];
  try {
    const top = (source as Window).top;
    return top && top !== source ? [source, top] : [source];
  } catch {
    return [source];
  }
}
