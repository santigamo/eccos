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
  "src/components/auth",
  "src/components/blocks/auth-13",
  "src/components/setup-paths",
  "src/components/dashboard/backup-codes-sheet.tsx",
  "src/components/dashboard/setup-window-strip.tsx",
  "src/components/dashboard/step-up-sheet.tsx",
  "src/components/dashboard/two-factor.tsx",
  "src/routes/forgot-password.tsx",
  "src/routes/invitations.tsx",
  "src/routes/onboarding.tsx",
  "src/routes/reset-password.tsx",
  "src/routes/setup.tsx",
  "src/routes/signin.tsx",
  "src/routes/signup.tsx",
  "src/routes/workspaces.new.tsx",
];

export const ALLOWED: { file: string; text: string; why: string }[] = [
  { file: "src/components/blocks/app-shell-7/components/app-header.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/app-shell-7/components/app-sidebar.tsx", text: "v0.1.0", why: "a version stamp" },
  { file: "src/components/dashboard/numbers-table.tsx", text: "· WABA", why: "Meta's id label, beside a machine id" },
  { file: "src/components/connect-wizard/fix-card.tsx", text: "A7K2-9PQ4", why: "a sample access code in an illustration" },
  { file: "src/components/connect-wizard/start-step.tsx", text: "B", why: "the WhatsApp Business app icon's letter" },
  { file: "src/components/connect-wizard/write-step.tsx", text: "S", why: "Santi's monogram" },
  { file: "src/components/blocks/auth-13/signup-view.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/auth-13/components/two-factor-form.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/auth-13/components/workspace-form.tsx", text: "Eccos", why: "the brand" },
  { file: "src/components/blocks/auth-13/components/login-form.tsx", text: "Eccos", why: "the brand" },
];
