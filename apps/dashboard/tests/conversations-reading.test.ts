import { describe, expect, test } from "bun:test";
import {
  contactsOf,
  conversationTitle,
  conversationsSearch,
  locationOf,
  mediaIdOf,
  mediaSrc,
  previewOf,
  relativeTime,
  canActOn,
  dividerBefore,
  senderLabelOf,
  threadEntries,
  uniqueBy,
} from "../src/lib/conversations";
import { formatCustomerId, normalizeCustomerId, normalizeNumberSearch, shortCustomerId } from "../src/lib/customer-id";
import { keepLastGood } from "../src/hooks/use-last-good";
import { absorbNewest, appendOlder, bridgeTo, findInPages, startWalk } from "../src/lib/history";
import type { CursorPage, MessageRecord, Result } from "../src/server/gateway";

/**
 * How the conversation inbox READS stored messages (`src/lib/conversations.ts`)
 * and how "load older" and live refreshes merge pages (`src/lib/history.ts`,
 * `src/hooks/use-older-pages.ts`).
 *
 * The walk is tested as the hook runs it: pages are normalized to walk order
 * (newest first), then merged. Fixtures use reserved fake numbers (555-01xx)
 * and fake Meta ids only.
 */

function message(overrides: Partial<MessageRecord> & Pick<MessageRecord, "id">): MessageRecord {
  return {
    waId: "15550100001",
    direction: "in",
    origin: "live",
    type: "text",
    text: null,
    content: null,
    at: 1_700_000_000_000,
    status: null,
    error: null,
    targetId: null,
    phoneNumberId: "phone-a",
    ...overrides,
  };
}

describe("media", () => {
  test("inbound media keeps its id under `media`; a send keeps it on the typed object", () => {
    const inbound = message({ id: "in-1", type: "image", content: JSON.stringify({ media: { id: "m-1" } }) });
    const outbound = message({ id: "out-1", type: "image", direction: "out", content: JSON.stringify({ id: "m-2" }) });
    expect(mediaIdOf(inbound)).toBe("m-1");
    expect(mediaIdOf(outbound)).toBe("m-2");
  });

  test("a send by link has no media to fetch, and a non-media row has none either", () => {
    const byLink = message({ id: "out-2", type: "image", direction: "out", content: JSON.stringify({ link: "https://example.test/a.jpg" }) });
    expect(mediaIdOf(byLink)).toBeNull();
    expect(mediaIdOf(message({ id: "t-1", type: "text", content: JSON.stringify({ id: "x" }) }))).toBeNull();
  });

  test("the media route is `/media/<wabaId>/<mediaId>`, and needs both ids", () => {
    expect(mediaSrc("waba-a", "m-1")).toBe("/media/waba-a/m-1");
    expect(mediaSrc(undefined, "m-1")).toBeNull();
    expect(mediaSrc("waba-a", null)).toBeNull();
  });

  test("a row whose content will not parse reads as having no media", () => {
    expect(mediaIdOf(message({ id: "bad", type: "image", content: "{not json" }))).toBeNull();
  });
});

describe("locations and contacts", () => {
  test("a location names its place and links to a map of its coordinates", () => {
    const location = locationOf(
      message({
        id: "loc-1",
        type: "location",
        content: JSON.stringify({ location: { latitude: 40.4, longitude: -3.7, name: "Consulta", address: "Calle Ejemplo 1" } }),
      }),
    );
    expect(location?.name).toBe("Consulta");
    expect(location?.address).toBe("Calle Ejemplo 1");
    expect(location?.mapHref).toContain("query=40.4,-3.7");
  });

  test("a contact card reduces to its name and numbers", () => {
    const [contact] = contactsOf(
      message({
        id: "c-1",
        type: "contacts",
        content: JSON.stringify({
          contacts: [{ name: { formatted_name: "Ana Ejemplo" }, phones: [{ phone: "+15550100003" }, {}] }],
        }),
      }),
    );
    expect(contact).toEqual({ name: "Ana Ejemplo", phones: ["+15550100003"] });
  });

  test("a contact with no name still reads as a contact", () => {
    const [contact] = contactsOf(message({ id: "c-2", type: "contacts", content: JSON.stringify({ contacts: [{}] }) }));
    expect(contact?.name).toBe("Unnamed contact");
  });
});

describe("threadEntries", () => {
  const TEXT = message({ id: "t-1", text: "Hola" });

  test("an edit folds into its target: the new text replaces the old and the target is marked", () => {
    const edit = message({ id: "e-1", type: "edit", text: "Hola, ¿qué tal?", targetId: "t-1", at: 1_700_000_005_000 });
    const entries = threadEntries([TEXT, edit]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ text: "Hola, ¿qué tal?", edited: true, deleted: false });
  });

  test("the newest edit wins, because the thread is in time order", () => {
    const first = message({ id: "e-1", type: "edit", text: "primera", targetId: "t-1", at: 2 });
    const second = message({ id: "e-2", type: "edit", text: "segunda", targetId: "t-1", at: 3 });
    expect(threadEntries([TEXT, first, second])[0]?.text).toBe("segunda");
  });

  test("a revoke marks its target deleted and stops being a row", () => {
    const revoke = message({ id: "r-1", type: "revoke", targetId: "t-1" });
    const entries = threadEntries([TEXT, revoke]);
    expect(entries.map((entry) => entry.message.id)).toEqual(["t-1"]);
    expect(entries[0]?.deleted).toBe(true);
  });

  test("a reaction lands on its target, and an empty one removes the sender's reaction", () => {
    const up = message({ id: "x-1", type: "reaction", content: JSON.stringify({ reaction: { messageId: "t-1", emoji: "👍" } }), targetId: "t-1" });
    const removed = message({ id: "x-2", type: "reaction", content: JSON.stringify({ reaction: { messageId: "t-1", emoji: "" } }), targetId: "t-1" });
    const entries = threadEntries([TEXT, up, removed]);
    expect(entries.map((entry) => entry.message.id)).toEqual(["t-1"]);
    expect(entries[0]?.reactions).toEqual([]);
  });

  test("a reaction Meta later refused does not land, and leaves the earlier one in place", () => {
    const reaction = (id: string, emoji: string, status: "sent" | "failed") =>
      message({ id, type: "reaction", direction: "out", status, targetId: "t-1", content: JSON.stringify({ reaction: { messageId: "t-1", emoji } }) });
    const entries = threadEntries([TEXT, reaction("x-1", "👍", "sent"), reaction("x-2", "❤️", "failed")]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.reactions).toEqual(["👍"]);
    expect(entries[0]?.myReaction).toBe("👍");
  });

  test("one reaction per sender per message: the latest wins", () => {
    const first = message({ id: "x-1", type: "reaction", content: JSON.stringify({ reaction: { messageId: "t-1", emoji: "👍" } }), targetId: "t-1", at: 2 });
    const second = message({ id: "x-2", type: "reaction", content: JSON.stringify({ reaction: { messageId: "t-1", emoji: "❤️" } }), targetId: "t-1", at: 3 });
    expect(threadEntries([TEXT, first, second])[0]?.reactions).toEqual(["❤️"]);
  });

  test("the customer and the business are two senders, so each keeps its own reaction", () => {
    const customer = message({ id: "x-1", type: "reaction", content: JSON.stringify({ reaction: { messageId: "t-1", emoji: "👍" } }), targetId: "t-1", at: 2 });
    const staff = message({ id: "x-2", direction: "out", type: "reaction", content: JSON.stringify({ reaction: { messageId: "t-1", emoji: "👍" } }), targetId: "t-1", at: 3 });
    expect(threadEntries([TEXT, customer, staff])[0]?.reactions).toEqual(["👍", "👍"]);
  });

  test("an act whose target is not in the page stays as its own row", () => {
    const orphanEdit = message({ id: "e-9", type: "edit", text: "nuevo", targetId: "gone" });
    const orphanReaction = message({ id: "x-9", type: "reaction", content: JSON.stringify({ reaction: { messageId: "gone", emoji: "🎉" } }), targetId: "gone" });
    const entries = threadEntries([orphanEdit, orphanReaction]);
    expect(entries.map((entry) => entry.message.id)).toEqual(["e-9", "x-9"]);
    expect(entries[0]?.edited).toBe(false);
  });
});

describe("quotes and reactions in the thread", () => {
  const TEXT = message({ id: "t-1", text: "Hola" });
  const reply = (overrides: Partial<MessageRecord> = {}) =>
    message({ id: "r-1", text: "Sí", targetId: "t-1", at: 2, ...overrides });
  const react = (id: string, direction: MessageRecord["direction"], emoji: string) =>
    message({
      id,
      type: "reaction",
      direction,
      targetId: "t-1",
      at: 3,
      content: JSON.stringify({ reaction: { messageId: "t-1", emoji } }),
    });

  test("a reply quotes its target: the customer by name, the business as You, with the target's text", () => {
    expect(threadEntries([TEXT, reply()])[1]?.quoted).toEqual({ id: "t-1", found: true, sender: "Customer", preview: "Hola" });
    const staff = message({ id: "t-2", direction: "out", text: "Mensaje nuestro", at: 1 });
    expect(threadEntries([staff, reply({ targetId: "t-2" })])[1]?.quoted).toEqual({
      id: "t-2",
      found: true,
      sender: "You",
      preview: "Mensaje nuestro",
    });
  });

  test("a target that is not in the thread is named as not loaded, with no sender", () => {
    expect(threadEntries([reply()])[0]?.quoted).toEqual({
      id: "t-1",
      found: false,
      sender: null,
      preview: "Original message not loaded",
    });
  });

  test("the quote reads the target after its edits, and says so when it was deleted", () => {
    const edit = message({ id: "e-1", type: "edit", text: "Hola, ¿qué tal?", targetId: "t-1", at: 1 });
    expect(threadEntries([TEXT, edit, reply()])[1]?.quoted).toMatchObject({ preview: "Hola, ¿qué tal?" });
    const revoke = message({ id: "v-1", type: "revoke", targetId: "t-1", at: 1 });
    expect(threadEntries([TEXT, revoke, reply()])[1]?.quoted).toMatchObject({ found: true, preview: "Message deleted" });
  });

  test("a target that is not text names its kind", () => {
    const photo = message({ id: "i-1", type: "image", content: JSON.stringify({ media: { id: "m-1" } }) });
    expect(threadEntries([photo, reply({ targetId: "i-1" })])[1]?.quoted).toEqual({
      id: "i-1",
      found: true,
      sender: "Customer",
      preview: "Photo",
    });
  });

  test("a message without a target quotes nothing, and an act never quotes, even a missing target", () => {
    expect(threadEntries([TEXT])[0]?.quoted).toBeNull();
    const orphanEdit = message({ id: "e-9", type: "edit", text: "nuevo", targetId: "gone" });
    expect(threadEntries([orphanEdit])[0]?.quoted).toBeNull();
  });

  test("myReaction is the business's own emoji, and an empty one removes it", () => {
    expect(threadEntries([TEXT, react("x-1", "out", "👍")])[0]?.myReaction).toBe("👍");
    expect(threadEntries([TEXT, react("x-1", "in", "❤️")])[0]?.myReaction).toBeNull();
    expect(threadEntries([TEXT, react("x-1", "out", "👍"), react("x-2", "out", "")])[0]?.myReaction).toBeNull();
  });

  test("a reader can act on a message, but not on a deleted one, an act, or a notice", () => {
    const entry = (overrides: Partial<MessageRecord> & Pick<MessageRecord, "id">) => threadEntries([message(overrides)])[0]!;
    expect(canActOn(entry({ id: "a" }))).toBe(true);
    expect(canActOn(entry({ id: "b", type: "image" }))).toBe(true);
    for (const type of ["reaction", "edit", "revoke", "system", "unsupported", "media_placeholder"]) {
      expect(canActOn(entry({ id: type, type }))).toBe(false);
    }
    const revoke = message({ id: "v-1", type: "revoke", targetId: "t-1" });
    expect(canActOn(threadEntries([TEXT, revoke])[0]!)).toBe(false);
  });
});

describe("date dividers", () => {
  const DAY = 86_400_000;
  const NOON = Date.UTC(2026, 10, 9, 12);
  const at = (time: number) => threadEntries([message({ id: String(time), at: time })])[0]!;

  test("no divider while the day goes on", () => {
    expect(dividerBefore(at(Date.UTC(2026, 10, 9, 1)), at(NOON), NOON)).toBeNull();
  });

  test("the first loaded entry gets its date, and is not a new conversation", () => {
    expect(dividerBefore(undefined, at(NOON), NOON)).toEqual({ label: "Today", newConversation: false });
  });

  test("the day before reads Yesterday, and an older day gets its date", () => {
    expect(dividerBefore(undefined, at(Date.UTC(2026, 10, 8, 20)), NOON)?.label).toBe("Yesterday");
    expect(dividerBefore(undefined, at(Date.UTC(2026, 10, 1, 10)), NOON)?.label).toBe("1 Nov 2026");
  });

  test("days are the viewer's, so the divider agrees with the time under the message", () => {
    const before = at(Date.UTC(2026, 10, 8, 23, 59));
    const after = at(Date.UTC(2026, 10, 9, 0, 1));
    expect(dividerBefore(before, after, NOON)).toEqual({ label: "Today", newConversation: false });
    // 00:59 and 01:01 in Madrid: the same day there.
    expect(dividerBefore(before, after, NOON, undefined, "Europe/Madrid")).toBeNull();
    // 20:59 the 8th and 21:01 the 8th in São Paulo, a day before its noon.
    expect(dividerBefore(undefined, after, NOON, undefined, "America/Sao_Paulo")?.label).toBe("Yesterday");
  });

  test("Yesterday is the calendar day before, across a DST change", () => {
    const madrid = (now: number, time: number) => dividerBefore(undefined, at(time), now, undefined, "Europe/Madrid")?.label;
    // Monday 30 Mar 00:30 CEST, after the 23-hour Sunday.
    const afterSpring = Date.UTC(2026, 2, 29, 22, 30);
    expect(madrid(afterSpring, Date.UTC(2026, 2, 29, 10))).toBe("Yesterday");
    expect(madrid(afterSpring, Date.UTC(2026, 2, 28, 22, 10))).toBe("28 Mar 2026");
    // Sunday 25 Oct 23:30 CET, the 25-hour day.
    const afterFall = Date.UTC(2026, 9, 25, 22, 30);
    expect(madrid(afterFall, Date.UTC(2026, 9, 24, 10))).toBe("Yesterday");
  });

  test("a gap of a day or more starts a new conversation, and just under it does not", () => {
    const start = Date.UTC(2026, 10, 1, 10);
    expect(dividerBefore(at(start), at(start + DAY), NOON)).toMatchObject({ newConversation: true });
    expect(dividerBefore(at(start), at(start + DAY - 1), NOON)).toMatchObject({ newConversation: false });
  });
});

describe("previews and times", () => {
  test("the list's preview marks the staff's own sends and names a deletion", () => {
    expect(previewOf({ type: "text", text: "Hola", direction: "in", at: 1 })).toBe("Hola");
    expect(previewOf({ type: "text", text: "Te esperamos", direction: "out", at: 1 })).toBe("You: Te esperamos");
    expect(previewOf({ type: "revoke", text: null, direction: "in", at: 1 })).toBe("Message deleted");
    expect(previewOf({ type: "image", text: null, direction: "echo", at: 1 })).toBe("You: Photo");
  });

  test("a preview with text or a caption shows it, and one without names its kind the way the thread does", () => {
    expect(previewOf({ type: "image", text: "Mira esto", direction: "in", at: 1 })).toBe("Mira esto");
    expect(previewOf({ type: "unsupported", text: null, direction: "in", at: 1 })).toBe("Unsupported message");
    expect(previewOf({ type: "location", text: null, direction: "in", at: 1 })).toBe("Location");
    expect(previewOf({ type: "order", text: null, direction: "in", at: 1 })).toBe("order");
  });

  test("the list's time is a short read, and the same moment across each unit", () => {
    const now = 1_700_000_000_000;
    expect(relativeTime(now - 10_000, now)).toBe("just now");
    expect(relativeTime(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe("3 h ago");
    expect(relativeTime(now - 2 * 86_400_000, now)).toBe("2 d ago");
    expect(relativeTime(now - 90 * 86_400_000, now)).toBe("16 Aug 2023");
  });

  test("a timestamp in the future reads as just now, not as a negative age", () => {
    expect(relativeTime(2_000, 1_000)).toBe("just now");
  });
});

describe("who sent a message", () => {
  test("only a live send through Eccos is 'Sent via Eccos'; an echo or an imported business reply is not", () => {
    expect(senderLabelOf({ direction: "in", origin: "live" })).toBe("Customer");
    expect(senderLabelOf({ direction: "out", origin: "live" })).toBe("Sent via Eccos");
    expect(senderLabelOf({ direction: "echo", origin: "live" })).toBe("Sent from the WhatsApp Business app");
    expect(senderLabelOf({ direction: "echo", origin: "history" })).toBe("Sent from the WhatsApp Business app");
    // A row an older build stored as an API send from history is still a business reply.
    expect(senderLabelOf({ direction: "out", origin: "history" })).toBe("Sent from the WhatsApp Business app");
  });
});

describe("conversations URL", () => {
  test("a bare id typed into the URL selects the thread, as a quoted one does", () => {
    // The router reads `?waId=34600111222` as a JSON number and `?waId="34600111222"` as text.
    expect(conversationsSearch({ waId: 34600111222, wabaId: 102938475647382 })).toEqual({
      waId: "34600111222",
      wabaId: "102938475647382",
    });
    expect(conversationsSearch({ waId: "34600111222", wabaId: "102938475647382" })).toEqual({
      waId: "34600111222",
      wabaId: "102938475647382",
    });
    expect(conversationsSearch({ waId: "+34 600 111 222" })).toEqual({ waId: "34600111222", wabaId: undefined });
    expect(conversationsSearch({ waId: "abc", wabaId: {} })).toEqual({ waId: undefined, wabaId: undefined });
  });

  test("a BSUID in the URL selects its thread as written", () => {
    expect(conversationsSearch({ waId: "US.13491208655302741918" })).toEqual({
      waId: "US.13491208655302741918",
      wabaId: undefined,
    });
  });

  test("the search is trimmed, and a blank one is no search", () => {
    expect(conversationsSearch({ q: "  Ana  " }).q).toBe("Ana");
    expect(conversationsSearch({ q: "   " }).q).toBeUndefined();
    expect(conversationsSearch({ q: "" }).q).toBeUndefined();
    expect(conversationsSearch({}).q).toBeUndefined();
  });

  test("a numeric search is read as the digits the router parsed", () => {
    expect(conversationsSearch({ q: 600 }).q).toBe("600");
    expect(conversationsSearch({ q: 600111222 }).q).toBe("600111222");
  });

  test("a search longer than 100 characters is cut to 100", () => {
    expect(conversationsSearch({ q: "a".repeat(150) }).q).toBe("a".repeat(100));
  });

  test("a search cut mid-word does not keep a trailing space", () => {
    const cut = conversationsSearch({ q: `${"a".repeat(99)} b` }).q;
    expect(cut).toBe("a".repeat(99));
  });

  test("a non-text search is no search", () => {
    expect(conversationsSearch({ q: { text: "Ana" } }).q).toBeUndefined();
    expect(conversationsSearch({ q: ["Ana"] }).q).toBeUndefined();
  });
});

describe("customer ids and dedupe", () => {
  test("a typed number is normalized to digits, so a pasted +34 number reads the same as the bare one", () => {
    expect(normalizeCustomerId("  15550100001 ")).toBe("15550100001");
    expect(normalizeCustomerId("+1 (555) 010-0001")).toBe("15550100001");
    expect(normalizeCustomerId("+34 600 000 001")).toBe("34600000001");
    expect(normalizeCustomerId("abc")).toBeUndefined();
    expect(normalizeCustomerId("0034 600 000 001")).toBe("34600000001");
    expect(normalizeCustomerId(34600000001)).toBe("34600000001");
    expect(normalizeCustomerId("1 - 2")).toBeUndefined();
    expect(normalizeCustomerId("00123")).toBeUndefined();
    expect(normalizeCustomerId(undefined)).toBeUndefined();
  });

  test("a log's number search takes 3 digits or more of a number in any format, or a BSUID whole", () => {
    expect(normalizeNumberSearch(" 600 ")).toBe("600");
    expect(normalizeNumberSearch("+34 (600) 11")).toBe("3460011");
    expect(normalizeNumberSearch(346)).toBe("346");
    expect(normalizeNumberSearch("0034 600")).toBe("34600");
    expect(normalizeNumberSearch("00 6")).toBe("006");
    expect(normalizeNumberSearch("00002")).toBe("00002");
    expect(normalizeNumberSearch("00123")).toBe("00123");
    expect(normalizeNumberSearch("34")).toBeUndefined();
    expect(normalizeNumberSearch("hola")).toBeUndefined();
    expect(normalizeNumberSearch("US.13491208655302741918")).toBe("US.13491208655302741918");
    expect(normalizeNumberSearch(undefined)).toBeUndefined();
  });

  test("a BSUID is kept verbatim, never stripped to its digits", () => {
    expect(normalizeCustomerId(" US.13491208655302741918 ")).toBe("US.13491208655302741918");
    expect(normalizeCustomerId("CC.ENT.a1B2c3")).toBe("CC.ENT.a1B2c3");
    expect(normalizeCustomerId("us.1349")).toBeUndefined();
    expect(normalizeCustomerId("US.13/49")).toBeUndefined();
  });

  test("a BSUID is never written with a +, and a title shortens it", () => {
    expect(formatCustomerId("34600000001")).toBe("+34600000001");
    expect(formatCustomerId("+34 600 000 001")).toBe("+34 600 000 001");
    expect(formatCustomerId("US.13491208655302741918")).toBe("US.13491208655302741918");
    expect(shortCustomerId("34600000001")).toBe("+34600000001");
    expect(shortCustomerId("+34 600 000 001")).toBe("+34 600 000 001");
    expect(shortCustomerId("US.13491208655302741918")).toBe("US.…741918");
    expect(shortCustomerId("CC.ENT.abcdefghijk")).toBe("CC.ENT.…fghijk");
    expect(shortCustomerId("US.1234")).toBe("US.1234");
    expect(conversationTitle("US.13491208655302741918", null)).toBe("US.…741918");
    expect(conversationTitle("US.13491208655302741918", "Ana")).toBe("Ana");
    expect(conversationTitle("34600000001", null)).toBe("+34600000001");
  });

  test("a page that overlaps the one before keeps the first copy", () => {
    expect(uniqueBy(["a", "b", "a", "c"], (item) => item)).toEqual(["a", "b", "c"]);
  });
});

describe("walking pages", () => {
  const key = (item: string) => item;
  const page = (ids: string[], nextCursor: string | null): CursorPage<string> => ({ items: ids, nextCursor });
  const range = (from: number, to: number) => {
    const ids: string[] = [];
    for (let n = from; n >= to; n--) ids.push(`m${n}`);
    return ids;
  };

  test("a page loaded older follows what is loaded, and the cursor moves past it", () => {
    const newest = startWalk(page(["m50", "m49"], "c1"));
    const second = appendOlder(newest, page(["m48", "m47"], "c2"), key);
    expect(second).toEqual({ items: ["m50", "m49", "m48", "m47"], cursor: "c2" });
    expect(appendOlder(second, page(["m46"], null), key)).toEqual({
      items: ["m50", "m49", "m48", "m47", "m46"],
      cursor: null,
    });
  });

  test("a live refresh that still reaches the loaded top keeps the history below it", () => {
    const loaded = appendOlder(startWalk(page(["m50", "m49"], "c1")), page(["m48", "m47"], "c2"), key);
    const refreshed = absorbNewest(loaded, page(["m51", "m50"], "c9"), key);
    expect(refreshed).toEqual({ items: ["m51", "m50", "m49", "m48", "m47"], cursor: "c2" });
  });

  test("a refresh keeps loaded items the fresh page no longer carries", () => {
    const loaded = startWalk(page(range(50, 41), "c1"));
    const refreshed = absorbNewest(loaded, page(["m60", "m59", ...range(50, 42)], "c2"), key);
    expect(refreshed.items).toEqual([...range(60, 59), ...range(50, 41)]);
  });

  test("more new messages than one page holds bridge the gap before the refresh lands", async () => {
    const loaded = appendOlder(startWalk(page(["m50", "m49"], "c1")), page(["m48"], "c2"), key);
    const fresh = page(range(110, 61), "f1");
    const older: Record<string, CursorPage<string>> = {
      f1: page(range(60, 51), "f2"),
      f2: page(["m50", "m49"], "c1"),
    };
    const bridge = await bridgeTo(fresh, "m50", key, async (cursor) => ({ ok: true, data: older[cursor] as CursorPage<string> }));
    expect(bridge).toEqual({ ok: true, data: { items: range(60, 51), reachedTop: true } });
    const refreshed = absorbNewest(loaded, fresh, key, bridge.ok ? bridge.data : undefined);
    expect(refreshed.items).toEqual([...range(110, 51), "m50", "m49", "m48"]);
    expect(refreshed.cursor).toBe("c2");
  });

  test("when the old top has aged out, the walk is rebuilt from what is there and marked at its end", async () => {
    const loaded = startWalk(page(["m50", "m49"], "c1"));
    const fresh = page(range(110, 61), "f1");
    const older: Record<string, CursorPage<string>> = {
      f1: page(range(60, 51), "f2"),
      f2: page(["m40"], null),
    };
    const bridge = await bridgeTo(fresh, "m50", key, async (cursor) => ({ ok: true, data: older[cursor] as CursorPage<string> }));
    const refreshed = absorbNewest(loaded, fresh, key, bridge.ok ? bridge.data : undefined);
    expect(refreshed).toEqual({ items: [...range(110, 61), ...range(60, 51), "m40"], cursor: null });
  });

  test("a failed fetch while bridging is reported, not folded in", async () => {
    const fresh = page(range(110, 61), "f1");
    const bridge = await bridgeTo(fresh, "m50", key, async () => ({ ok: false, kind: "unreachable", error: "boom" }));
    expect(bridge).toEqual({ ok: false, kind: "unreachable", error: "boom" });
  });

  test("a number past the first page is found, within the page budget", async () => {
    const first = page(["m50", "m49"], "c1");
    const older = async (cursor: string): Promise<Result<CursorPage<string>>> => ({
      ok: true,
      data: cursor === "c1" ? page(["m40", "m39"], "c2") : page(["m30"], null),
    });
    expect(await findInPages(first, (item) => item === "m39", older, 5)).toBe("m39");
    expect(await findInPages(first, (item) => item === "m30", older, 2)).toBeUndefined();
  });
});

describe("a thread across two pages", () => {
  // The gateway returns each page oldest first and walks older with the cursor.
  // The hook keeps the walk newest first, so the reader sees the whole thread in order.
  const TWO_PAGE = {
    newest: [
      message({ id: "m3", text: "tres", at: 3 }),
      message({ id: "m4", text: "cuatro", at: 4 }),
      message({ id: "e2", type: "edit", targetId: "m2", text: "dos (segunda)", at: 6 }),
    ],
    older: [
      message({ id: "m1", text: "uno", at: 1 }),
      message({ id: "m2", text: "dos", at: 2 }),
      message({ id: "e1", type: "edit", targetId: "m2", text: "dos (primera)", at: 5 }),
    ],
  };
  const walkOrder = (items: MessageRecord[]) => [...items].reverse();
  const key = (item: MessageRecord) => item.id;

  test("the two pages read as one thread, oldest first, and the newest edit wins", () => {
    const newest = startWalk({ items: walkOrder(TWO_PAGE.newest), nextCursor: "older" });
    const walk = appendOlder(newest, { items: walkOrder(TWO_PAGE.older), nextCursor: null }, key);
    const chronological = [...walk.items].reverse();
    expect(chronological.map((row) => row.id)).toEqual(["m1", "m2", "e1", "m3", "m4", "e2"]);
    const entries = threadEntries(chronological);
    expect(entries.map((entry) => entry.message.id)).toEqual(["m1", "m2", "m3", "m4"]);
    expect(entries[1]).toMatchObject({ text: "dos (segunda)", edited: true });
  });
});

describe("a failed refresh keeps what was shown", () => {
  const FAILURE = { ok: false as const, kind: "unreachable" as const, error: "boom" };

  test("a successful read is shown and becomes the last good one", () => {
    const { shown, good } = keepLastGood(null, { ok: true, data: "fresh" }, "acct:waba");
    expect(shown).toEqual({ ok: true, data: "fresh", failure: null });
    expect(good).toEqual({ scope: "acct:waba", data: "fresh" });
  });

  test("a failed refresh shows the last good data for the same scope, with the failure beside it", () => {
    const good = { scope: "acct:waba", data: "loaded" };
    const { shown, good: kept } = keepLastGood(good, FAILURE, "acct:waba");
    expect(shown).toEqual({ ok: true, data: "loaded", failure: FAILURE });
    expect(kept).toBe(good);
  });

  test("a failure in another scope has nothing to fall back on", () => {
    const good = { scope: "acct:other", data: "loaded" };
    expect(keepLastGood(good, FAILURE, "acct:waba").shown).toBe(FAILURE);
    expect(keepLastGood(null, FAILURE, "acct:waba").shown).toBe(FAILURE);
  });
});
