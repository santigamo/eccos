/**
 * What tests/i18n-hardcoded-text.test.ts scans, and what it lets through.
 *
 * MIGRATED: the paths (files or directories, relative to apps/dashboard) whose
 * user-facing text lives in src/messages. Translating a new area adds its paths here.
 *
 * ALLOWED: text that stays as written in every language, with the reason.
 */
export const MIGRATED: string[] = [
  "src/components/blocks/app-shell-7",
  "src/components/connect-wizard",
  "src/components/numbers",
  "src/components/language-menu.tsx",
  "src/components/theme-menu.tsx",
  "src/components/dashboard/connect-link-dialog.tsx",
  "src/components/dashboard/connect-outcome.tsx",
  "src/components/dashboard/held-replay.tsx",
  "src/components/dashboard/numbers-table.tsx",
  "src/components/dashboard/remove-number-dialog.tsx",
  "src/components/dashboard/subscription-notice.tsx",
  "src/components/dashboard/support-text.tsx",
  "src/routes/numbers.tsx",
  // Workspace administration: billing, members, settings, webhooks, API keys, attach-by-token.
  "src/routes/billing.tsx",
  "src/routes/members.tsx",
  "src/routes/invitations.tsx",
  "src/routes/settings.tsx",
  "src/routes/webhooks.tsx",
  "src/routes/api-keys.tsx",
  "src/routes/numbers_.attach-token.tsx",
  "src/components/dashboard/api-keys.tsx",
  "src/components/dashboard/backup-codes-sheet.tsx",
  "src/components/dashboard/billing-panel.tsx",
  "src/components/dashboard/billing-redirect.tsx",
  "src/components/dashboard/billing-view.tsx",
  "src/components/dashboard/change-role-dialog.tsx",
  "src/components/dashboard/connect-token.tsx",
  "src/components/dashboard/conversation-retention.tsx",
  "src/components/dashboard/forwarding-target.tsx",
  "src/components/dashboard/invitations-table.tsx",
  "src/components/dashboard/invite-member-sheet.tsx",
  "src/components/dashboard/members-table.tsx",
  "src/components/dashboard/plain-table.tsx",
  "src/components/dashboard/remove-member-dialog.tsx",
  "src/components/dashboard/resubscribe-action.tsx",
  "src/components/dashboard/role-choices.tsx",
  "src/components/dashboard/role-note.tsx",
  "src/components/dashboard/settings-section.tsx",
  "src/components/dashboard/step-up-sheet.tsx",
  "src/components/dashboard/two-factor.tsx",
  "src/components/dashboard/workspace-panel.tsx",
];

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
];
