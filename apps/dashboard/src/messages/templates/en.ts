import { plural } from "../../i18n/format";
import { languageNameIn } from "../../lib/template-languages";
import type { TabState } from "../../lib/template-group";

/** "A", "A and B", "A, B and C". */
const join = (items: string[]) =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** The templates area: the list, the authoring page, the send sheet and the rules that refuse a draft. */
export const en = {
  kicker: "Cloud API",
  /** A template language named in this locale: the curated English labels, or the platform's own names. */
  languageName: (code: string) => languageNameIn("en", code),
  /** "A, B and C" in this language. */
  list: join,

  statuses: {
    approved: "approved",
    pending: "pending",
    rejected: "rejected",
    paused: "paused",
    disabled: "disabled",
    pending_deletion: "pending deletion",
    in_appeal: "in appeal",
    flagged: "flagged",
    limit_exceeded: "limit exceeded",
    "not created": "not created",
  } as Record<string, string>,
  unknownStatus: "unknown",
  categories: { utility: "Utility", marketing: "Marketing", authentication: "Authentication" } as Record<string, string>,
  quality: {
    high: "High",
    medium: "Medium",
    low: "Low",
    notRated: "Not rated yet",
    of: (label: string) => `${label} quality`,
    inLine: (label: string) => `Quality ${label}`,
  },
  rejection: {
    ABUSIVE_CONTENT: "Abusive content",
    CATEGORY_NOT_AVAILABLE: "Category not available",
    INCORRECT_CATEGORY: "Incorrect category",
    INVALID_FORMAT: "Invalid format",
    PROMOTIONAL: "Promotional content",
    SCAM: "Flagged as a scam",
    TAG_CONTENT_MISMATCH: "Content does not match the category",
  } as Record<string, string>,

  page: {
    title: "Templates",
    columns: { name: "Name", category: "Category", language: "Language", status: "Status", updated: "Updated", actions: "Actions" },
    open: (name: string) => `Open ${name}`,
    actionsFor: (name: string, language: string | undefined) => `Actions for ${name}${language ? ` (${language})` : ""}`,
    search: "Search templates by name or text",
    searchPlaceholder: "Search",
    filterByStatus: "Filter templates by status",
    allStatuses: "all statuses",
    newTemplate: "New template",
    noMatchesLabel: "NO MATCHES",
    noMatches: "No templates match this search.",
    clearFilters: "Clear filters",
    emptyLabel: "NO TEMPLATES",
    empty:
      "Templates are the only way to message a customer who has not written in the last 24 hours. Create one and Meta reviews it, often within minutes.",
    loadFailedTitle: "Failed to load templates",
    loadFailed: "The gateway returned an error while loading message templates.",
  },
  rowMenu: {
    send: "Send test",
    sendList: "Send to a list",
    edit: "Edit",
    view: "View",
    addLanguage: "Add language",
    duplicate: "Duplicate",
    delete: "Delete",
  },

  deleteDialog: {
    title: "Delete this template?",
    approved: "Deleting an approved template blocks its name from reuse for 30 days.",
    other: "This permanently removes the template.",
    refused: "Meta refused the deletion",
    refusedNoReason: "Meta refused it without saying why.",
    cancel: "Cancel",
    confirm: "Delete template",
    busy: "Deleting…",
  },
  discard: {
    editTitle: "Discard these changes?",
    createTitle: "Discard this draft?",
    submittingEdit:
      "This edit is still being submitted. Leaving now abandons Meta's answer to an edit that may already have been applied.",
    submittingCreate:
      "This template is still being submitted. Leaving now abandons Meta's answer to a creation that may already have succeeded.",
    editBody: "Nothing has been changed at Meta yet. The edits typed here are lost.",
    createBody: "Nothing has been created yet. The name, header, body, examples, footer and buttons typed here are lost.",
    keep: "Keep editing",
    discard: "Discard draft",
  },

  authoring: {
    newTemplate: "New template",
    back: "Templates",
    loadFailedTitle: "Failed to load templates",
    loadFailed: "The gateway could not read this account's templates, so the template cannot be authored here yet.",
    yourBusiness: "Your business",
    notFoundLabel: "NOT FOUND",
    notFound:
      "No template with this name is among the templates loaded for this WhatsApp Business Account. It may have been deleted.",
    backToTemplates: "Back to templates",
  },

  editor: {
    sharedTitle: "Template",
    sharedCreate: "Shared by every language. The name can't be changed once Meta has it.",
    sharedEdit: "Shared by every language.",
    name: "Name",
    nameHint: "Lowercase letters, numbers and underscores.",
    duplicateAsNew: "Duplicate as new name",
    category: "Category",
    categoryHint: "Meta may reassign it on review.",
    categoryAppliesTo: "Applies to rejected and paused languages",
    contentTitle: "Content",
    contentHint: "One version per language. Meta reviews each one on its own.",
    languages: "Languages",
    addLanguage: "Add language",
    preview: (language: string) => `Preview · ${language}`,
    metaReview: "Meta review",
    cancel: "Cancel",
    submitting: "Submitting…",
    tabAria: (label: string, code: string, state: string | null) => `${label}, ${code}${state ? `, ${state}` : ""}`,
    categorized: (language: string, category: string) => `Meta categorized ${language} as ${category}.`,
    sentForReview: (languages: string) => `${languages} sent to Meta for review.`,
    submittedToast: (name: string, count: number) =>
      `${name} submitted in ${count} ${plural("en", count, { one: "language", other: "languages" })}.`,
    submittedToastDetail: "Meta reviews each one, usually within minutes.",
  },

  tabStates: {
    INCOMPLETE: "incomplete",
    EDITED: "edited",
    "IN REVIEW": "in review",
    REJECTED: "rejected",
    "NOT CREATED": "not created",
    "EDIT REFUSED": "edit refused",
  } satisfies Record<TabState, string> as Record<TabState, string>,

  group: {
    lockedApproved: "Locked while a language is approved",
    lockedPending: "Locked while Meta reviews a language",
    lockedNone: "Locked while no language can be edited",
    pending: (language: string) =>
      `Meta is reviewing ${language}, usually for a few minutes. It can be edited again once Meta answers.`,
    notEditable: (status: string) => `Meta does not allow editing a template that is ${status}.`,
    refusedChanges: (language: string) => `Meta refused the changes to ${language}.`,
    notCreated: (language: string) => `Meta did not create ${language}.`,
    createdButNot: (created: string, createdCount: number, failed: string) =>
      `${created} ${plural("en", createdCount, { one: "was", other: "were" })} created. ${failed} was not.`,
    unsent: (languages: string, count: number) =>
      `${languages} ${plural("en", count, { one: "has", other: "have" })} unsent changes.`,
    createMany: (count: number) => `Create ${count} languages`,
    create: "Create template",
    submitMany: (count: number) => `Submit ${count} languages for review`,
    retry: (language: string) => `Retry ${language}`,
    submit: (language: string) => `Submit ${language} for review`,
    nameFirst: "Name the template before it can be created.",
    noChanges: "No unsent changes.",
    needsBody: (language: string, verb: "created" | "submitted") =>
      `${language} needs a body before it can be ${verb}.`,
    needsExample: (language: string, n: number) => `${language} needs an example for {{${n}}}.`,
    withLanguage: (language: string, reason: string) => `${language}: ${reason}`,
    headerKinds: {
      TEXT: "Text header",
      IMAGE: "Image",
      VIDEO: "Video",
      DOCUMENT: "Document",
      LOCATION: "Location",
    } as Record<string, string>,
    buttonKinds: {
      quick_reply: "Quick reply",
      copy_code: "Copy code",
      otp: "One-time password",
      flow: "Flow",
    } as Record<string, string>,
    exampleLabel: (key: string) => `Example ${key}`,
  },

  /** What the console can and cannot author from a template Meta already has. */
  reading: {
    authentication: "Authentication templates are managed in WhatsApp Manager.",
    named: "It uses named variables, which the console does not author yet.",
    noBody: "Meta returned this template without a body.",
    component: (type: string) => `It has a ${type} component, which the console does not author.`,
    header: (kind: string) => `It has ${kind}, which the console does not author yet.`,
    headerKinds: {
      TEXT: "a text header",
      LOCATION: "a location header",
    } as Record<string, string>,
    buttons: "Its buttons are not all links, and the console authors link buttons only.",
  },

  panel: {
    language: "Language",
    removeLanguage: "Remove this language",
    actionsFor: (label: string) => `Actions for ${label}`,
    submittedHere: "Submitted from this page",
    updated: (date: string) => `updated ${date}`,
    rejected: (language: string, reason: string | null) => `Meta rejected ${language}: ${reason ?? "no reason given"}.`,
    rejectedHint:
      "Change what Meta flagged and submit it again. If the message is meant to sell, duplicate it as a Marketing template.",
    approvedEditNotice:
      "This template is approved. Submitting sends it back to Meta's review, and sends with it may fail until Meta approves it again, which can take up to 24 hours. An approved template can be edited once every 24 hours and up to 10 times in 30 days. If it is in active use, duplicate it as a new template instead.",
    editOrDuplicate: { before: "Edit or duplicate it in", link: "WhatsApp Manager", after: "." },
  },

  fields: {
    headerOptional: "Header (image, video or document) · optional",
    headerFormats: { none: "No header", image: "Image", video: "Video", document: "Document" } as Record<string, string>,
    headerFileHint: (types: string, maxMb: number) =>
      `${types}, up to ${maxMb} MB. A sample for Meta's reviewers, never sent to anyone. You choose the file the customer gets when you send each message.`,
    chooseFile: "Choose file",
    replaceFile: "Replace file",
    uploading: "Uploading…",
    headerUploading: "The header file is still uploading.",
    currentSample: "The sample Meta already has",
    uploadRefused: "Meta did not accept the file.",
    uploadFailed: "The file was not uploaded. Try again.",
    body: "Body",
    insertVariable: (n: number) => `Insert variable {{${n}}}`,
    bodyPlaceholder: "Hi {{1}}, your order is on its way.",
    bodyHint: "{{1}}, {{2}}… are filled in when you send.",
    samples: "Sample values for Meta's reviewers. Never sent to anyone.",
    example: (n: number) => `Example {{${n}}}`,
    footer: "Footer · optional",
    footerPlaceholder: "Powered by Eccos",
    footerShown: "Footer",
    footerHint: "Static text under the body. No variables.",
    buttons: (max: number) => `Buttons · up to ${max} links`,
    buttonLabel: (n: number) => `Button ${n} label`,
    buttonUrl: (n: number) => `Button ${n} URL`,
    removeButton: (n: number) => `Remove button ${n}`,
    labelPlaceholder: "Label",
    exampleOne: "Example {{1}}",
    addButton: "+ Add button",
    scope: {
      before:
        "The console creates templates with an optional image, video or document header, a body with positional variables ({{1}}, {{2}}…), an optional footer, and up to three URL buttons. For text or location headers, carousels, authentication templates, or quick-reply buttons, use",
      link: "WhatsApp Manager",
      after: ".",
    },
    header: "Header",
    buttonsReadOnly: "Buttons",
  },

  preview: {
    aria: "Preview as the customer sees it in WhatsApp",
    businessAccount: "Business account",
    today: "Today",
    bodyEmpty: "The body appears here.",
    seeAll: "See all options",
    button: "Button",
    document: "Document",
    pdf: "PDF",
  },

  send: {
    sendLabel: "Send test message",
    threw: { title: "Send failed", detail: "The console could not complete the send. Check Messages before trying again." },
    message: "Message",
    from: "From",
    to: "To",
    recipient: "Recipient",
    recipientPlaceholder: "+34 600 00 00 11",
    recipientScheduled: "Include the country code.",
    recipientTest: "With a Cloud API test number, only recipients on its allowed list can receive messages.",
    headerLabel: (kind: string) => `${kind} header`,
    mediaKinds: { image: "image", video: "video", document: "document" } as Record<string, string>,
    fileLimits: (types: string, maxMb: number) => `${types}, up to ${maxMb} MB.`,
    removeFile: "Remove",
    linkLabel: "Public link to the file",
    linkPlaceholder: "Or a public link",
    headerNeeded: "Choose a file, or paste a link that starts with https://.",
    fileOtherNumber: "You changed the number: choose the file again.",
    buttonLinks: "Button links",
    button: (n: number) => `Button ${n}`,
    preview: "Preview",
    yourBusiness: "Your business",
    scheduling: "Scheduling…",
    cancelable: "You can cancel it from the list until it is sent.",
    sent: "Sent",
    sending: "Sending…",
    sendAnother: "Send another",
    sentLine: (messageId: string) => `Sent · ${messageId}`,
    viewInMessages: "View in messages",
    openNumbers: "Open Numbers",
  },

  sendSheet: {
    back: "← Templates",
    loading: "Loading templates…",
    loadFailedTitle: "Templates did not load",
    loadFailed: "The gateway returned an error while loading message templates.",
    noneLabel: "NO APPROVED TEMPLATES",
    approvedList: "Approved templates",
  },

  /** Why a template or a draft is refused, worded for the operator. */
  rules: {
    sendThroughApi: "Send it through the API instead.",
    kinds: { image: "image", video: "video", document: "document", location: "location", copy_code: "copy_code", otp: "otp", flow: "flow" } as Record<string, string>,
    authentication: "Authentication templates carry a one-time code the console cannot mint.",
    carousel: "This template has a carousel, which the console cannot build.",
    limitedTimeOffer: "This template has a limited-time offer, which the console cannot build.",
    headerKind: (kind: string) => `This template's header is a ${kind || "kind"} the console cannot build.`,
    headerParameter: "This template's header takes a parameter, which the console cannot fill in yet.",
    buttonKind: (kind: string) => `This template has a ${kind} button, which the console cannot build.`,
    variablesUnlined: "This template's variables cannot be lined up with inputs.",
    variablesGap: "This template numbers its parameters with a gap, so the console cannot line them up.",
    bodyEmpty: "The body cannot be empty.",
    bodyLength: (length: number, max: number) => `The body is ${length} characters; Meta allows ${max}.`,
    bodyNamed: "Named parameters cannot be created here — use {{1}}, {{2}}… instead.",
    bodyZero: "Variables are numbered from {{1}} — {{0}} is not one.",
    bodyTooMany: (max: number) => `A template body takes at most ${max} variables.`,
    bodyGap: (max: number, missing: number) =>
      `Variables must run {{1}} to {{${max}}} with no gaps — {{${missing}}} is missing.`,
    footerLength: (max: number) => `A footer is at most ${max} characters.`,
    footerVariable: "A footer cannot contain variables like {{1}}.",
    footerMultiline: "A footer must be a single line of text.",
    buttonsTooMany: (max: number) => `A template carries at most ${max} buttons.`,
    buttonLabelMissing: (n: number) => `Button ${n} needs a label.`,
    buttonLabelLength: (n: number, max: number) => `Button ${n}'s label is over ${max} characters.`,
    buttonLabelMultiline: (n: number) => `Button ${n}'s label must be one line.`,
    buttonUrlMissing: (n: number) => `Button ${n} needs a URL.`,
    buttonUrlScheme: (n: number) => `Button ${n}'s URL must start with https://.`,
    buttonUrlLength: (n: number, max: number) => `Button ${n}'s URL is over ${max} characters.`,
    buttonUrlUnclosed: (n: number) => `Button ${n}'s URL has a {{ that is not closed.`,
    buttonUrlVariableName: (n: number) =>
      `Button ${n}'s URL variable must be {{1}} or a name of up to 128 characters: letters a to z without accents, numbers and underscores.`,
    buttonUrlVariableMismatch: (n: number) =>
      `Button ${n}'s URL has a named variable, which cannot be mixed with numbered ones in the body or another button.`,
    buttonExampleMissing: (n: number) => `Button ${n} has a dynamic URL and needs an example URL.`,
    headerFileMissing: "The header needs a file.",
    headerFileType: (types: string) => `The header takes ${types}.`,
    headerFileSize: (maxMb: number) => `The file is over ${maxMb} MB.`,
    warnings: {
      "edge-variable":
        "Templates that start or end with a variable are a common rejection reason. Consider surrounding it with text.",
      "mostly-variables": "This body is mostly variables. Reviewers reject templates whose meaning is not clear without them.",
    },
  },

  unanswered: {
    title: "No answer",
    detail: "The request failed before Meta answered. Reload the template to see whether Meta has this language, then try again.",
  },
};

export type TemplatesCopy = typeof en;
