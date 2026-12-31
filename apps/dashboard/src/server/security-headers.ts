/**
 * No other site may frame the console: its consent and approval pages take one click. There is no
 * `script-src`: the Facebook SDK, analytics and the support widget load scripts of their own
 * (docs/deployment.md#support-copilot), whose screenshots also need a `<base>` of this origin.
 */
const SECURITY_HEADERS = {
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
};

/** The response with the console's security headers; one a route set itself stays, such as media's stricter policy. */
export function withSecurityHeaders(response: Response): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!secured.headers.has(name)) secured.headers.set(name, value);
  }
  return secured;
}
