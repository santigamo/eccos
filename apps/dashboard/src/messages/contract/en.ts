export const en = {
  /** One sentence around its link, beside the button that creates the workspace. */
  notice: {
    before: "By creating the workspace you accept the",
    link: "Eccos contract",
    after: "and confirm that you use Eccos for a business or professional activity.",
  },
  dialog: {
    title: (date: string) => `A new contract applies from ${date}`,
    titleInForce: "Accept the contract to continue",
    body: (workspace: string, date: string) =>
      `As an owner, you accept it for the whole ${workspace} workspace. You can close this and decide later, until ${date}.`,
    bodyInForce: (workspace: string, date: string) =>
      `It applies from ${date}, and an owner has to accept it for the ${workspace} workspace. Your messages, the API and forwarding keep working in the meantime.`,
    read: "Read the contract",
    accept: "Accept the contract",
    accepting: "Accepting…",
    retry: "Could not record the acceptance right now. Please try again.",
    changed: "The contract changed while this page was open. Read the current one and accept it.",
    exits: "Without accepting",
    exportHow: "To export your data, create an API key and follow the",
    exportGuide: "export guide",
    apiKeys: "API keys",
    billing: "Billing",
    switchWorkspace: "Switch workspace",
  },
};

export type ContractCopy = typeof en;
