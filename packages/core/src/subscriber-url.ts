// Where Eccos may forward events: a public https host. The gateway enforces it; the console checks it before saving.

function parseIpv4Address(hostname: string): number[] | null {
  const octets = hostname.split(".");
  if (octets.length !== 4 || !octets.every((part) => /^\d+$/.test(part))) return null;
  const parsed = octets.map(Number);
  return parsed.every((part) => part >= 0 && part <= 255) ? parsed : null;
}

function parseIpv6Address(hostname: string): number[] | null {
  if (!hostname.includes(":")) return null;
  let value = hostname;
  if (value.includes(".")) {
    const separator = value.lastIndexOf(":");
    if (separator < 0) return null;
    const ipv4 = parseIpv4Address(value.slice(separator + 1));
    if (!ipv4) return null;
    const a = ipv4[0];
    const b = ipv4[1];
    const c = ipv4[2];
    const d = ipv4[3];
    if (a === undefined || b === undefined || c === undefined || d === undefined) return null;
    const high = (a << 8) | b;
    const low = (c << 8) | d;
    value = `${value.slice(0, separator + 1)}${high.toString(16)}:${low.toString(16)}`;
  }

  const sections = value.split("::");
  if (sections.length > 2) return null;
  const parseSection = (section: string): number[] | null => {
    if (!section) return [];
    const parts = section.split(":");
    if (!parts.every((part) => /^[0-9a-f]{1,4}$/i.test(part))) return null;
    return parts.map((part) => Number.parseInt(part, 16));
  };
  const left = parseSection(sections[0] ?? "");
  const right = parseSection(sections.length === 2 ? sections[1] ?? "" : "");
  if (!left || !right) return null;
  if (sections.length === 1) return left.length === 8 ? left : null;
  if (left.length + right.length >= 8) return null;
  return [...left, ...Array.from({ length: 8 - left.length - right.length }, () => 0), ...right];
}

function isPrivateIpv4Address(octets: number[]): boolean {
  const [a, b] = octets;
  if (a === undefined || b === undefined) return false;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 198 && b >= 18 && b <= 19) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function isPrivateSubscriberHostname(rawHostname: string): boolean {
  const hostname = rawHostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "local" ||
    hostname.endsWith(".local")
  ) {
    return true;
  }

  if (/^\d+$/.test(hostname.replaceAll(".", ""))) return true;

  const ipv4 = parseIpv4Address(hostname);
  if (ipv4) return isPrivateIpv4Address(ipv4);

  const ipv6 = parseIpv6Address(hostname);
  if (!ipv6) return false;
  const first = ipv6[0] ?? 0;
  const high = ipv6[6] ?? 0;
  const low = ipv6[7] ?? 0;
  const embeddedIpv4 = [high >> 8, high & 0xff, low >> 8, low & 0xff];
  const isMapped = ipv6.slice(0, 5).every((part) => part === 0) && ipv6[5] === 0xffff;
  const isIpv4Compatible = ipv6.slice(0, 6).every((part) => part === 0);
  return (
    (isMapped || isIpv4Compatible) && isPrivateIpv4Address(embeddedIpv4)
  ) || (
    ipv6.every((part) => part === 0) ||
    (ipv6.slice(0, 7).every((part) => part === 0) && ipv6[7] === 1) ||
    (first & 0xfe00) === 0xfc00 ||
    (first & 0xffc0) === 0xfe80 ||
    (first & 0xffc0) === 0xfec0 ||
    (first & 0xff00) === 0xff00
  );
}

/** Trimmed, or throws saying what is wrong with it. */
export function validateSubscriberUrl(rawUrl: string): string {
  const value = rawUrl.trim();
  if (!value) throw new Error("invalid subscriber URL: must not be empty");
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("invalid subscriber URL: must be a valid URL");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("invalid subscriber URL: must use https");
  }
  if (parsed.username || parsed.password) {
    throw new Error("invalid subscriber URL: credentials are not allowed");
  }
  if (isPrivateSubscriberHostname(parsed.hostname)) {
    throw new Error("invalid subscriber URL: private hosts are not allowed");
  }
  if (!parsed.hostname.startsWith("[") && !parsed.hostname.replace(/\.$/, "").includes(".")) {
    throw new Error("invalid subscriber URL: the host has no domain, as when only part of the address was pasted");
  }
  return value;
}

export function isSubscriberUrl(value: string): boolean {
  try {
    validateSubscriberUrl(value);
    return true;
  } catch {
    return false;
  }
}
