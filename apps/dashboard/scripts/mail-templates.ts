/**
 * Prints every email template the console sends, in every language, as the JSON a
 * provider sync takes: `{"templates":[{"id","subject","body_text","body_html"}, ...]}`.
 * English keeps the bare id (`verify-email`); the others carry the language
 * (`verify-email-es`). Usage: `bun run mail:templates > templates.json`.
 */
import { AUTH_TEMPLATES } from "../src/auth/auth-templates";
import { FUNNEL_TEMPLATES } from "../src/server/funnel-templates";

const templates = [...AUTH_TEMPLATES, ...FUNNEL_TEMPLATES].map(({ id, subject, body_text, body_html }) => ({ id, subject, body_text, body_html }));
console.log(JSON.stringify({ templates }));
