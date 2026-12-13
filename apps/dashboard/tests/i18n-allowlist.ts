/**
 * What tests/i18n-hardcoded-text.test.ts scans, and what it lets through.
 *
 * MIGRATED: the paths (files or directories, relative to apps/dashboard) whose
 * user-facing text lives in src/messages. The whole console is listed: a new
 * component or route is scanned the day it is added.
 *
 * ALLOWED: text that stays as written in every language, with the reason.
 */
export const MIGRATED: string[] = ["src/components", "src/routes", "src/ui.tsx"];

export const ALLOWED: { file: string; text: string; why: string }[] = [
  { file: "src/components/blocks/app-shell-7/components/app-header.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/app-shell-7/components/app-sidebar.tsx", text: "v0.1.0", why: "a version stamp" },
  { file: "src/components/dashboard/numbers-table.tsx", text: "· WABA", why: "Meta's id label, beside a machine id" },
  { file: "src/components/connect-wizard/fix-card.tsx", text: "A7K2-9PQ4", why: "a sample access code in an illustration" },
  { file: "src/components/connect-wizard/start-step.tsx", text: "B", why: "the WhatsApp Business app icon's letter" },
  { file: "src/components/connect-wizard/write-step.tsx", text: "S", why: "Santi's monogram" },
  { file: "src/routes/webhooks.tsx", text: "x-eccos-signature", why: "an HTTP header name, the same in every language" },
  { file: "src/routes/webhooks.tsx", text: "x-webhook-event", why: "an HTTP header name, the same in every language" },
  { file: "src/routes/webhooks.tsx", text: "x-idempotency-key", why: "an HTTP header name, the same in every language" },
  { file: "src/components/dashboard/connect-token.tsx", text: "EAAG…", why: "the prefix of a Meta access token, a sample value" },
  { file: "src/components/dashboard/forwarding-target.tsx", text: "https://example.com/webhook", why: "a sample URL" },
  { file: "src/components/dashboard/return-origin.tsx", text: "https://app.example.com", why: "a sample origin" },
  { file: "src/components/blocks/auth-13/signup-view.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/auth-13/components/two-factor-form.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/auth-13/components/workspace-form.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/auth-13/components/login-form.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/auth-13/oauth-consent-view.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/auth-13/oauth-workspace-view.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/templates/language-fields.tsx", text: "https://example.com/…", why: "a sample URL in a placeholder" },
  { file: "src/components/templates/template-editor.tsx", text: "order_update", why: "a sample template name in a placeholder" },
  { file: "src/components/templates/send-test-sheet.tsx", text: "https://…", why: "the shape of a link in a placeholder" },
  { file: "src/components/broadcasts/compose-message.tsx", text: "https://…", why: "a URL placeholder" },
  { file: "src/components/scheduled/scheduled-example.tsx", text: "appt-8812", why: "a sample schedule key, as the API takes it" },
  {
    file: "src/components/scheduled/scheduled-example.tsx",
    text: "appointment_reminder · en · +34 600 111 222",
    why: "a sample template name, language code and number",
  },
  { file: "src/components/logs/retry-failed-sheet.tsx", text: "x-idempotency-key", why: "an HTTP header name" },
  { file: "src/routes/index.tsx", text: "· v", why: "a version stamp" },
  { file: "src/routes/index.tsx", text: "messages", why: "the key a count row is worded by, not rendered text" },
  { file: "src/routes/index.tsx", text: "deliveries", why: "the key a count row is worded by, not rendered text" },
  { file: "src/routes/webhooks.tsx", text: "deliveries", why: "the key a count row is worded by, not rendered text" },
  { file: "src/routes/messages.tsx", text: "messages", why: "the key a count row is worded by, not rendered text" },
  { file: "src/ui.tsx", text: "GATEWAY", why: "the name of the service binding, shown as code" },
];

/** The vendored data grid's parts and options the console never renders (no pinning, selection, sorting menus or drag and drop). */
const UNUSED_GRID: Record<string, string[]> = {
  "data-grid-table-dnd-rows.tsx": ["Drag to reorder row"],
  "data-grid-column-visibility.tsx": ["Toggle Columns"],
  "data-grid-table-dnd.tsx": ["Drag to reorder"],
  "data-grid-table.tsx": ["Unpin row", "Pin row", "Select row", "Select all", "Collapse row", "Expand row"],
  "data-grid-column-header.tsx": ["Asc", "Desc", "Pin to left", "Pin to right", "Move to Left", "Move to Right", "Columns", "Unpin", "column"],
  "data-grid-column-filter.tsx": ["selected", "No results found.", "Clear filters"],
};

for (const [name, texts] of Object.entries(UNUSED_GRID)) {
  for (const text of texts) {
    ALLOWED.push({ file: `src/components/reui/data-grid/${name}`, text, why: "a vendored data-grid feature the console does not render" });
  }
}
