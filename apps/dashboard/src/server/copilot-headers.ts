/**
 * What a page's security headers must allow for the Avisso widget: its loader script, the config
 * fetch it makes from the page, and its iframe, which asks for the screen and the microphone. The
 * console sends no CSP and no Permissions-Policy today (nor does the fallback proxy), so nothing
 * changes; once either exists, the widget's origin joins it here. A null origin (copilot off)
 * leaves the headers as they are.
 */

const CSP_DIRECTIVES: Record<string, string[]> = {
  "script-src": ["default-src"],
  "connect-src": ["default-src"],
  "frame-src": ["child-src", "default-src"],
};
const DELEGATED = new Set(["display-capture", "microphone"]);

export function withCopilotHeaders(headers: Headers, origin: string | null): void {
  if (!origin) return;
  const csp = headers.get("content-security-policy");
  if (csp) headers.set("content-security-policy", cspWith(csp, origin));
  const permissions = headers.get("permissions-policy");
  if (permissions) headers.set("permissions-policy", permissionsWith(permissions, origin));
}

function cspWith(policy: string, origin: string): string {
  const directives = policy
    .split(";")
    .map((directive) => directive.trim().split(/\s+/))
    .filter(([name]) => name);
  const find = (name: string) => directives.find(([n]) => n?.toLowerCase() === name);
  for (const [name, fallbacks] of Object.entries(CSP_DIRECTIVES)) {
    let directive = find(name);
    if (!directive) {
      const fallback = fallbacks.map(find).find(Boolean);
      if (!fallback) continue;
      directive = [name, ...fallback.slice(1)];
      directives.push(directive);
    }
    const sources = directive.slice(1).filter((source) => source !== "'none'");
    if (sources.includes("*") || sources.includes(origin)) continue;
    directive.splice(1, directive.length - 1, ...sources, origin);
  }
  return directives.map((directive) => directive.join(" ")).join("; ");
}

/** A feature the policy leaves out keeps its default (`self`), which the iframe's `allow` delegates. */
function permissionsWith(policy: string, origin: string): string {
  const quoted = `"${origin}"`;
  return policy
    .split(",")
    .map((item) => {
      const [feature = "", value = ""] = item.split("=").map((part) => part.trim());
      if (!DELEGATED.has(feature.toLowerCase()) || value === "*") return item.trim();
      const members = value.replace(/^\(|\)$/g, "").split(/\s+/).filter(Boolean);
      if (members.includes(quoted) || members.includes("*")) return item.trim();
      return `${feature}=(${[...members, quoted].join(" ")})`;
    })
    .join(", ");
}
