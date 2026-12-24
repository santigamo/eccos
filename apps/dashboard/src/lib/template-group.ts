/**
 * A template name as the authoring page reads it: one tab per language, the
 * state word each wears, and what the one primary action sends.
 */

import {
  blankDraft,
  exampleValueOf,
  exampleValues,
  isDraftDirty,
  languageBlocker,
  type HeaderDraft,
  type LanguageDraft,
  type TemplateCategory,
} from "./template-draft";
import { type TemplatesCopy, en } from "../messages/templates/en";
import { authoringReading, canEditStatus, statusWord, templateView, type TemplateRecord, type TemplateView } from "./template-view";

/** A refusal in the console's words, with Meta's own sentence when it explains. */
export interface Notice {
  title: string;
  detail: string;
  secondary?: string;
}

/** What the page holds for one language beyond what Meta has. */
export interface LanguageState {
  /** The operator's copy, once they touched it. */
  draft?: LanguageDraft;
  /** Not at Meta when the page opened: a draft to create. */
  added?: boolean;
  /** What a duplicate started from, so an untouched copy is not dirty. */
  seed?: LanguageDraft;
  /** Sent to Meta by this page: read as in review until the page is left. */
  sent?: LanguageDraft;
  /** Meta's refusal of the last send. */
  error?: Notice;
}

export type TabState = "INCOMPLETE" | "EDITED" | "IN REVIEW" | "REJECTED" | "NOT CREATED" | "EDIT REFUSED";

export interface LanguageTab {
  language: string;
  draft: LanguageDraft;
  /** Meta's copy of this language, or `null` when it is not at Meta. */
  initial: LanguageDraft | null;
  row: TemplateRecord | null;
  /** Meta's status, or PENDING once this page sent it; `null` for a draft. */
  status: string | null;
  /** Why the panel is read-only, or `null` when it can be edited. */
  readOnly: string | null;
  error: Notice | null;
  /** Holds something the operator would lose by leaving. */
  dirty: boolean;
  /** Sending it also moves it to the page's category. */
  recategorize: boolean;
}

export interface GroupInput {
  /** This name's rows, as the list loaded them. */
  rows: TemplateRecord[];
  /** By language code, in tab order for the added ones. */
  languages: Record<string, LanguageState>;
  category: TemplateCategory;
  /** The category the page opened with: only a move away from it re-categorizes. */
  initialCategory: TemplateCategory;
}

export function pendingLine(language: string, m: TemplatesCopy = en): string {
  return m.group.pending(m.languageName(language));
}

/** Meta takes a new category on an editable language that is not approved. */
export function categoryMovable(row: TemplateRecord): boolean {
  const status = row.status?.toUpperCase();
  return status !== "APPROVED" && canEditStatus(status) && authoringReading(row).ok;
}

/** Why no language's category can change, read from Meta's statuses, or `null` when one can. */
export function categoryLock(rows: TemplateRecord[], m: TemplatesCopy = en): string | null {
  if (rows.some(categoryMovable)) return null;
  const statuses = rows.map((row) => row.status?.toUpperCase());
  if (statuses.includes("APPROVED")) return m.group.lockedApproved;
  if (statuses.includes("PENDING")) return m.group.lockedPending;
  return m.group.lockedNone;
}

/** The category a template name's languages share: the most common one the console authors. */
export function groupCategory(rows: TemplateRecord[]): TemplateCategory {
  const marketing = rows.filter((row) => row.category?.toUpperCase() === "MARKETING").length;
  const utility = rows.filter((row) => row.category?.toUpperCase() === "UTILITY").length;
  return marketing > utility ? "MARKETING" : "UTILITY";
}

export function buildTabs({ rows, languages, category, initialCategory }: GroupInput, m: TemplatesCopy = en): LanguageTab[] {
  const tabs: LanguageTab[] = [];
  const seen = new Set<string>();
  const moved = category !== initialCategory;
  for (const row of rows) {
    const language = row.language;
    if (!language || seen.has(language)) continue;
    seen.add(language);
    const own = languages[language] ?? {};
    const status = own.sent ? "PENDING" : (row.status?.toUpperCase() ?? null);
    const reading = authoringReading(row, m);
    const initial = reading.ok ? withoutShared(reading.draft) : null;
    const draft = own.draft ?? own.sent ?? initial ?? blankDraft(language);
    const readOnly =
      status === "PENDING"
        ? pendingLine(language, m)
        : !reading.ok
          ? reading.reason
          : !canEditStatus(status ?? undefined)
            ? m.group.notEditable(statusWord(status, m))
            : null;
    const recategorize = !readOnly && moved && categoryMovable(row) && row.category?.toUpperCase() !== category;
    tabs.push({
      language,
      draft,
      initial,
      row,
      status,
      readOnly,
      // In review at Meta, whatever the last send heard: a send that threw may still have landed.
      error: status === "PENDING" ? null : (own.error ?? null),
      dirty: !readOnly && (isDraftDirty(draft, initial) || recategorize),
      recategorize,
    });
  }
  for (const [language, own] of Object.entries(languages)) {
    if (seen.has(language) || !own.added) continue;
    if (own.sent) {
      const sent = own.sent;
      tabs.push({ language, draft: sent, initial: sent, row: null, status: "PENDING", readOnly: pendingLine(language, m), error: null, dirty: false, recategorize: false });
      continue;
    }
    const draft = own.draft ?? blankDraft(language);
    tabs.push({
      language,
      draft,
      initial: null,
      row: null,
      status: null,
      readOnly: null,
      error: own.error ?? null,
      dirty: isDraftDirty(draft, own.seed ?? null),
      recategorize: false,
    });
  }
  return tabs;
}

/**
 * The languages after a send, patched onto the latest map so nothing touched
 * meanwhile is lost: each sent language reads in review, the refused one keeps
 * its draft and the refusal.
 */
export function applySend(
  languages: Record<string, LanguageState>,
  sent: LanguageDraft[],
  failed: { language: string; notice: Notice } | null,
): Record<string, LanguageState> {
  const next = { ...languages };
  for (const draft of sent) next[draft.language] = { ...next[draft.language], sent: draft, error: undefined };
  if (failed) next[failed.language] = { ...next[failed.language], error: failed.notice };
  return next;
}

/** Ends the upload `id` in every language that holds it: a tab renamed or added meanwhile, or none if it was removed. */
export function settleUpload(
  languages: Record<string, LanguageState>,
  id: string,
  outcome: Pick<HeaderDraft, "sample"> | { error: string },
): Record<string, LanguageState> {
  return Object.fromEntries(
    Object.entries(languages).map(([code, own]) => {
      const header = own.draft?.header;
      if (!own.draft || header?.uploading !== id) return [code, own];
      return [code, { ...own, draft: { ...own.draft, header: { ...header, uploading: undefined, ...outcome } } }];
    }),
  );
}

/** A new language starts with the header of the one beside it: a missing image is easy to overlook. */
export function draftBeside(language: string, beside: LanguageDraft | null | undefined): LanguageDraft {
  const header = beside?.header ?? null;
  return { ...blankDraft(language), header: header && { ...header, error: undefined, inherited: true } };
}

function withoutShared({ language, header, body, examples, footer, buttons }: LanguageDraft): LanguageDraft {
  return { language, header, body, examples, footer, buttons };
}

/** The tabs the primary action sends: every language not at Meta, and every edited one. */
export function submission(tabs: LanguageTab[]): LanguageTab[] {
  return tabs.filter((tab) => !tab.readOnly && (tab.status === null || tab.dirty));
}

/** The one word a tab wears beside its language. `null` when there is nothing to say. */
export function tabState(tab: LanguageTab): TabState | null {
  if (tab.error) return tab.row ? "EDIT REFUSED" : "NOT CREATED";
  if (tab.status === "PENDING") return "IN REVIEW";
  const sent = !tab.readOnly && (tab.status === null || tab.dirty);
  if (sent && languageBlocker(tab.draft, "sent")) return "INCOMPLETE";
  if (tab.status === "REJECTED") return "REJECTED";
  if (tab.row && tab.dirty) return "EDITED";
  return null;
}

/** "Meta did not create Spanish." or "Meta refused the changes to Spanish." */
export function refusalLine(tab: LanguageTab, m: TemplatesCopy = en): string {
  const label = m.languageName(tab.language);
  return tab.row ? m.group.refusedChanges(label) : m.group.notCreated(label);
}

/** "A", "A and B", "A, B and C". */
export function listLanguages(languages: string[], m: TemplatesCopy = en): string {
  return m.list(languages.map(m.languageName));
}

export type AuthoringMode = "create" | "edit";

export function primaryLabel(mode: AuthoringMode, sending: LanguageTab[], active: string, m: TemplatesCopy = en): string {
  const g = m.group;
  if (mode === "create") return sending.length > 1 ? g.createMany(sending.length) : g.create;
  const only = sending[0];
  if (sending.length > 1) return g.submitMany(sending.length);
  if (only?.error) return g.retry(m.languageName(only.language));
  return g.submit(m.languageName(only?.language ?? active));
}

/** Why the primary is off, or `null` when it is live. */
export function barBlocker(mode: AuthoringMode, name: string, sending: LanguageTab[], m: TemplatesCopy = en): string | null {
  if (mode === "create" && !name.trim()) return m.group.nameFirst;
  if (sending.length === 0) return m.group.noChanges;
  for (const tab of sending) {
    const reason = languageBlocker(tab.draft, tab.status === null ? "created" : "submitted", m);
    if (reason) return reason;
  }
  return null;
}

/** The bar's line when nothing blocks: what happened, or what is waiting to be sent. */
export function barNote(mode: AuthoringMode, sending: LanguageTab[], created: string[], m: TemplatesCopy = en): string | null {
  const failed = sending.find((tab) => tab.error);
  if (failed) {
    if (failed.row || created.length === 0) return refusalLine(failed, m);
    return m.group.createdButNot(listLanguages(created, m), created.length, m.languageName(failed.language));
  }
  if (mode === "create" || sending.length === 0) return null;
  return m.group.unsent(listLanguages(sending.map((tab) => tab.language), m), sending.length);
}

/** What Meta stores for a language the form cannot hold; `null` when the draft says it all. */
export function storedView(tab: LanguageTab, m: TemplatesCopy = en): TemplateView | null {
  return tab.row && !authoringReading(tab.row, m).ok ? templateView(tab.row) : null;
}

export interface ReadOnlyContent {
  header: string | null;
  body: string;
  /** Placeholder (`{{1}}`, `{{customer_name}}`) and the example Meta reviewed. */
  examples: [string, string][];
  footer: string;
  buttons: { text: string; target: string; example: string }[];
}

/** A language that cannot be edited, laid out as the form would show it. */
export function readOnlyContent(tab: LanguageTab, m: TemplatesCopy = en): ReadOnlyContent {
  const view = storedView(tab, m);
  if (!view) {
    return {
      header: tab.draft.header ? (m.group.headerKinds[tab.draft.header.format.toUpperCase()] ?? null) : null,
      body: tab.draft.body,
      examples: exampleValues(tab.draft).map((value, index) => [`{{${index + 1}}}`, value]),
      footer: tab.draft.footer,
      buttons: tab.draft.buttons.map((button) => ({ text: button.text, target: button.url, example: button.example })),
    };
  }
  const header = view.header
    ? view.header.format === "TEXT"
      ? view.header.text
      : (m.group.headerKinds[view.header.format] ?? view.header.format)
    : null;
  return {
    header,
    body: view.body,
    examples: Object.entries(view.bodyExamples).map(([key, value]) => [`{{${key}}}`, value]),
    footer: view.footer,
    buttons: view.buttons.map((button) => ({
      text: button.text,
      target: button.url ?? button.phone ?? m.group.buttonKinds[button.kind] ?? "",
      example: button.url ? exampleValueOf(button.url, button.exampleUrl ?? "") : "",
    })),
  };
}
