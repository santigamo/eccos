import { expect, test } from "bun:test";
import { join } from "node:path";
import { Glob } from "bun";

// The server takes the workspace from the session, and another tab may have moved it. A write that says nothing of
// where it goes lands in the other workspace, so it compares what the page shows, or is here with why it need not.
const ID = "names a WABA, and one the session's workspace does not own is refused";
const OWN_ROW = "names a row that the server looks up in the session's workspace";
const USER = "is the user's own, whatever the workspace";
const EXEMPT: Record<string, string> = {
  approveAgentRequest: "names the user's own request, and it the workspace",
  exchangeConnectCode: "spends the state `startConnect` issued, bound to its account",
  confirmCheckout: "names a subscription, read only when it is of the session's account",
  acceptInvitation: "names the invitation, and it the workspace",
  selectOrganization: "names the workspace to move to",
  createOrganization: "makes a new workspace",
  confirmStepUpCode: USER,
  rememberUserLocale: USER,
  rememberUserTimeZone: USER,
  cancelInvitation: OWN_ROW,
  resendInvitation: OWN_ROW,
  removeMember: OWN_ROW,
  updateMemberRole: OWN_ROW,
  revokeApiKey: OWN_ROW,
  cancelBroadcast: ID,
  createBroadcast: ID,
  cancelScheduled: ID,
  scheduleSend: ID,
  markConversation: ID,
  retryDelivery: ID,
  retryFailedDeliveries: ID,
  sendTemplateTest: ID,
  sendText: ID,
  sendReaction: ID,
  createTemplate: ID,
  uploadTemplateSample: ID,
  uploadHeaderMedia: ID,
  editTemplate: ID,
  deleteTemplate: ID,
  setSubscriberConfig: ID,
  resubscribe: ID,
  recheckNumber: ID,
  removeNumber: ID,
};
const COMPARES = /requireShownWorkspace\(|organizationId !== |!== data\.organizationId|ownGrant\(|writeAccountPreference\(/;

test("every write compares the workspace on screen with the session's, or says why it need not", async () => {
  const root = join(import.meta.dir, "../src");
  const found = new Map<string, boolean>();
  let posts = 0;
  for (const file of new Glob("**/*.{ts,tsx}").scanSync(root)) {
    const source = (await Bun.file(join(root, file)).text()).replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*/g, "");
    posts += source.match(/createServerFn\([^)]*"POST"/g)?.length ?? 0;
    // One piece per top-level declaration.
    for (const piece of source.split(/\n(?=(?:export )?(?:const|async function|function) )/)) {
      const name = /^(?:export )?const (\w+) = createServerFn\(\{\s*method: "POST"/.exec(piece)?.[1];
      if (name) found.set(name, COMPARES.test(piece));
    }
  }
  // Every one was read, however it is written.
  expect(found.size).toBe(posts);
  expect(posts).toBeGreaterThan(40);
  expect([...found].filter(([name, compares]) => !compares && !(name in EXEMPT)).map(([name]) => name)).toEqual([]);
  expect(Object.keys(EXEMPT).filter((name) => found.get(name) !== false)).toEqual([]);
});
