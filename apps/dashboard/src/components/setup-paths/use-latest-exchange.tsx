import { useEffect, useMemo, useState } from "react";
import type { MessageRecord } from "@eccos/gateway-contract";
import { useLocale, useMessages, useTimeZone } from "../../i18n/context";
import type { Locale } from "../../i18n/locales";
import { rich } from "../../lib/rich-text";
import { plusNumber, shortTime } from "../../lib/setup-test";
import { type SetupCopy, setup } from "../../messages/setup";
import { en } from "../../messages/setup/en";
import { getConversation, listConversations } from "../../server/gateway";
import type { Proof } from "./activation-paywall";

/** How a proof's note draws the time inside it. */
export const CLOCK = { code: "font-mono text-xs text-foreground" };

/** The newest few written messages of one conversation, oldest first, as the paywall's proof. */
export function exchangeProof(waId: string, records: MessageRecord[], words: SetupCopy["proof"] = en.proof, locale?: Locale, zone?: string): Proof | null {
  const written = records
    .filter((m) => (m.direction === "in" || m.direction === "out") && m.text)
    .sort((a, b) => a.at - b.at)
    .slice(-3);
  const last = written.at(-1);
  if (!last) return null;
  const who = plusNumber(waId);
  const delivered = (m: MessageRecord) => m.status === "delivered" || m.status === "read";
  const time = shortTime(last.at, locale, zone);
  return {
    title: who,
    messages: written.map((m) => ({
      key: m.id,
      direction: m.direction === "in" ? "in" : "out",
      text: m.text ?? "",
      at: m.at,
      delivered: delivered(m),
    })),
    note: rich(last.direction === "out" && delivered(last) ? words.delivered(who, time) : words.received(who, time), CLOCK),
  };
}

/**
 * When the server reports activation the console was not watching (a reply
 * from the inbox, a send from the API), the proof is read back: the newest
 * conversation's last messages. Null until read, or when there are none.
 */
export function useLatestExchange(wabaId: string | undefined, active: boolean): Proof | null {
  const { proof: words } = useMessages(setup);
  const { locale } = useLocale();
  const zone = useTimeZone();
  const [thread, setThread] = useState<{ waId: string; records: MessageRecord[] } | null>(null);
  useEffect(() => {
    if (!active || !wabaId) return;
    let current = true;
    void (async () => {
      const list = await listConversations({ data: { wabaId, limit: 1 } });
      const waId = list.ok ? list.data.items[0]?.waId : undefined;
      if (!waId) return;
      const read = await getConversation({ data: { wabaId, waId, limit: 10 } });
      if (current && read.ok) setThread({ waId, records: read.data.items });
    })().catch(() => {
      // No proof: the paywall still renders, without the chat.
    });
    return () => {
      current = false;
    };
  }, [wabaId, active]);
  return useMemo(() => (thread ? exchangeProof(thread.waId, thread.records, words, locale, zone) : null), [thread, words, locale, zone]);
}
