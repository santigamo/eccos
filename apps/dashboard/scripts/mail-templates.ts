/**
 * What a provider sync needs, from the repo's templates.
 *
 *   bun run mail:templates                      the sync document for the mailbox:
 *                                               {"templates":[{id, subject, body_text, body_html}, ...]}
 *   bun run mail:templates -- --allowlist auth    the ids the auth key may send (JSON array)
 *   bun run mail:templates -- --allowlist funnel  the ids the funnel key may send (JSON array)
 *
 * All templates live in one mailbox, but two keys send them: the auth key (sender
 * hello@notify.eccos.chat) and the funnel key (sender santi@eccos.chat). English keeps the
 * bare id (`verify-email`); the other languages carry it (`verify-email-es`).
 *
 * The auth group also holds the connection-link mails (`connect-link-connected`, `-failed`).
 */
import { AUTH_TEMPLATES } from "../src/auth/auth-templates";
import { CONNECT_LINK_TEMPLATES } from "../src/server/connect-link-templates";
import { FUNNEL_TEMPLATES } from "../src/server/funnel-templates";

const authGroup = [...AUTH_TEMPLATES, ...CONNECT_LINK_TEMPLATES];
const rendered = [...authGroup, ...FUNNEL_TEMPLATES];
const flag = process.argv.indexOf("--allowlist");
const group = flag === -1 ? undefined : process.argv[flag + 1];

if (group === "auth") {
  console.log(JSON.stringify(authGroup.map((t) => t.id)));
} else if (group === "funnel") {
  console.log(JSON.stringify(FUNNEL_TEMPLATES.map((t) => t.id)));
} else if (flag !== -1) {
  console.error("--allowlist takes auth or funnel");
  process.exit(1);
} else {
  const templates = rendered.map(({ id, subject, body_text, body_html }) => ({ id, subject, body_text, body_html }));
  console.log(JSON.stringify({ templates }));
}
