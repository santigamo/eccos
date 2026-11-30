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
 * The auth group also holds the connection-link mails, whose templates the provider already has
 * and whose words this script does not render: their bare ids are listed so replacing the key's
 * allowlist keeps them. Their other languages join the group when their templates move into the
 * repo's catalog.
 */
import { AUTH_TEMPLATES } from "../src/auth/auth-templates";
import { FUNNEL_TEMPLATES } from "../src/server/funnel-templates";

const CONNECT_LINK_IDS = ["connect-link-connected", "connect-link-failed"];

const rendered = [...AUTH_TEMPLATES, ...FUNNEL_TEMPLATES];
const flag = process.argv.indexOf("--allowlist");
const group = flag === -1 ? undefined : process.argv[flag + 1];

if (group === "auth") {
  console.log(JSON.stringify([...AUTH_TEMPLATES.map((t) => t.id), ...CONNECT_LINK_IDS]));
} else if (group === "funnel") {
  console.log(JSON.stringify(FUNNEL_TEMPLATES.map((t) => t.id)));
} else if (flag !== -1) {
  console.error("--allowlist takes auth or funnel");
  process.exit(1);
} else {
  const templates = rendered.map(({ id, subject, body_text, body_html }) => ({ id, subject, body_text, body_html }));
  console.log(JSON.stringify({ templates }));
}
