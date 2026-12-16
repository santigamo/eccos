/** Coarse facts about the browser behind a request, for the audit log. The raw User-Agent is never kept. */
export interface ClientFacts {
  browser: "chrome" | "safari" | "firefox" | "edge" | "samsung" | "in-app" | "other";
  os: "ios" | "android" | "macos" | "windows" | "linux" | "other";
  mobile: boolean;
}

// Order matters: in-app browsers and Chromium forks also say "Chrome" or "Safari".
const BROWSERS: [RegExp, ClientFacts["browser"]][] = [
  [/FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|MicroMessenger|WhatsApp|Line\/|; wv\)/, "in-app"],
  [/SamsungBrowser/, "samsung"],
  [/Edg(e|A|iOS)?\//, "edge"],
  [/OPR\/|OPiOS|YaBrowser|UCBrowser/, "other"],
  [/Firefox\/|FxiOS/, "firefox"],
  [/Chrome\/|CriOS/, "chrome"],
  [/Safari\//, "safari"],
];

const PLATFORMS: Record<string, ClientFacts["os"]> = {
  android: "android",
  ios: "ios",
  macos: "macos",
  windows: "windows",
  linux: "linux",
  "chrome os": "linux",
};

function osFrom(ua: string): ClientFacts["os"] {
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Windows/.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/.test(ua)) return "macos";
  if (/Linux|CrOS/.test(ua)) return "linux";
  return "other";
}

/** From the User-Agent, refined by the Client Hints a Chromium browser sends. */
export function clientFacts(headers: Headers): ClientFacts {
  const ua = headers.get("user-agent") ?? "";
  const platform = headers.get("sec-ch-ua-platform")?.replaceAll('"', "").trim().toLowerCase();
  const hintMobile = headers.get("sec-ch-ua-mobile");
  const os = (platform && Object.hasOwn(PLATFORMS, platform) && PLATFORMS[platform]) || osFrom(ua);
  return {
    browser: BROWSERS.find(([pattern]) => pattern.test(ua))?.[1] ?? "other",
    os,
    mobile: hintMobile ? hintMobile === "?1" : os === "ios" || os === "android" || /Mobile/.test(ua),
  };
}
