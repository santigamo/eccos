/** Health data: the notice, the row in Settings, the yes dialog and the refusals of the 90-day limit. */
export const en = {
  title: "Health data",
  question: "Does this workspace handle health data regularly?",
  notRegular: "A single message somebody sends you on their own does not count as regular.",

  notice: {
    reason: "One of your numbers is in WhatsApp's health category.",
    action: "Answer in Settings",
    dismiss: "Dismiss",
  },

  panel: {
    description: "Tell Eccos if you handle health data regularly, as a clinic does. It limits how long conversations are kept.",
    unanswered: "Not answered",
    yes: "Yes",
    no: "No",
    answeredOn: (date: string) => `Answered on ${date}.`,
    whileYes: "Conversations are kept for 90 days at most. Changing to no lifts that limit and leaves the history window as it is.",
    ownerOnly: "Only an owner of this workspace can answer.",
    answerYes: "Yes, regularly",
    answerNo: "No",
    changeToYes: "Change to yes",
    changeToNo: "Change to no",
    saving: "Saving…",
    failed: "Could not confirm the answer. Please try again.",
  },

  dialog: {
    title: "This workspace handles health data regularly",
    limit: "Eccos will keep its conversations for 90 days at most.",
    twoFactor: "Ask every member to turn on two-factor authentication. Settings lists who has not.",
    disclaimer: "Eccos isn't designed or certified for health data; check with your adviser.",
    recommended: (window: string) => `${window} (recommended)`,
    forGood: "They are deleted for good.",
    cancel: "Cancel",
    confirm: "Answer yes",
    confirmDelete: "Answer yes and delete older history",
  },

  members: {
    title: "Members without two-factor",
    none: "Every member has two-factor authentication on.",
    unreadable: "Could not read which members have two-factor authentication.",
  },

  limit: {
    window: "This workspace handles health data, so conversations are kept for 90 days at most.",
    answer: "Conversations are now kept for longer than 90 days. Choose a window and answer again.",
    storage:
      "This workspace handles health data, so conversations are kept for 90 days at most. Choose a window of 90 days or less in Conversation history first.",
  },
};

export type HealthDataCopy = typeof en;
