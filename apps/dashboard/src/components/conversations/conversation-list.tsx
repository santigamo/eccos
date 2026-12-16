import { Link } from "@tanstack/react-router";
import { prefetchThread } from "../../hooks/use-thread";
import {
  FileTextIcon,
  ImageIcon,
  MapPinIcon,
  MessageSquareTextIcon,
  MicIcon,
  PencilIcon,
  SmilePlusIcon,
  StickerIcon,
  UserRoundIcon,
  VideoIcon,
  BanIcon,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLoadOnScroll } from "../../hooks/use-load-on-scroll";
import { useMessages, useTimes } from "../../i18n/context";
import { conversations as conversationsMessages } from "../../messages/conversations";
import { CONVERSATION_THREAD_ID, conversationTitle, previewOf, relativeTime } from "../../lib/conversations";
import { exactUtc } from "../../i18n/format";
import type { ConversationSummary } from "../../server/gateway";
import { GridEmptyState } from "../grid/empty-state";

/** The list's own voice: one icon per kind of message the preview can name. */
const TYPE_ICON: Record<string, LucideIcon> = {
  image: ImageIcon,
  sticker: StickerIcon,
  audio: MicIcon,
  video: VideoIcon,
  document: FileTextIcon,
  location: MapPinIcon,
  contacts: UserRoundIcon,
  reaction: SmilePlusIcon,
  edit: PencilIcon,
  revoke: BanIcon,
};

export interface ConversationListProps {
  items: ConversationSummary[];
  wabaId?: string;
  /**
   * The `wabaId` the row links carry: the URL's own, `null` when it has none
   * (the default number). Writing the resolved id instead changes the root and
   * list loaders' deps and reloads both. Defaults to `wabaId`.
   */
  linkWabaId?: string | null;
  selectedWaId?: string;
  /** The search the rows answer; the empty state names it and the row links keep it. */
  query?: string;
  now: number;
  canLoadOlder: boolean;
  loadingOlder: boolean;
  olderFailed: boolean;
  onLoadOlder: () => void;
}

/**
 * The conversations of one number, most recent first. Each row is a real link
 * to its thread (the `?waId=` address), so the selection survives a reload and
 * can be pasted to a colleague.
 */
export function ConversationList({
  items,
  wabaId,
  linkWabaId,
  selectedWaId,
  query,
  now,
  canLoadOlder,
  loadingOlder,
  olderFailed,
  onLoadOlder,
}: ConversationListProps) {
  const m = useMessages(conversationsMessages);
  const { root, sentinel } = useLoadOnScroll<HTMLOListElement, HTMLLIElement>(
    canLoadOlder && !olderFailed,
    onLoadOlder,
    items.length,
  );

  return (
    <section aria-label={m.list.aria} className="flex min-h-0 flex-1 flex-col">
      {selectedWaId ? (
        <a
          href={`#${CONVERSATION_THREAD_ID}`}
          onClick={(event) => {
            event.preventDefault();
            document.getElementById(CONVERSATION_THREAD_ID)?.focus();
          }}
          className="sr-only focus:not-sr-only focus:p-2 focus:text-sm"
        >
          {m.list.skip}
        </a>
      ) : null}
      <output className="sr-only">{loadingOlder ? m.list.loadingOlder : ""}</output>
      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          {query ? (
            <GridEmptyState label={m.list.noMatchesLabel} description={m.list.noMatches(query)} />
          ) : (
            <GridEmptyState
              label={m.list.emptyLabel}
              description={m.list.empty}
            />
          )}
        </div>
      ) : (
        <>
          {/* relative: the rows' sr-only text is absolutely positioned, and would otherwise escape this scroller and stretch the page. */}
          <ol ref={root} className="relative m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
            {items.map((conversation) => (
              <ConversationRow
                key={conversation.waId}
                conversation={conversation}
                wabaId={wabaId}
                linkWabaId={linkWabaId === undefined ? wabaId : (linkWabaId ?? undefined)}
                selected={conversation.waId === selectedWaId}
                query={query}
                now={now}
              />
            ))}
            {canLoadOlder || loadingOlder ? (
              <li
                ref={sentinel}
                aria-hidden="true"
                className="flex h-10 items-center justify-center text-xs text-muted-foreground"
              >
                {loadingOlder ? m.list.loading : null}
              </li>
            ) : null}
          </ol>
          {olderFailed ? (
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-(--line) p-3">
              <p role="alert" className="mr-auto text-sm text-destructive-foreground">
                {m.list.olderFailed}
              </p>
              {canLoadOlder ? (
                <Button type="button" variant="outline" size="sm" className="rounded-none" onClick={onLoadOlder}>
                  {m.list.tryAgain}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function ConversationRow({
  conversation,
  wabaId,
  linkWabaId,
  selected,
  query,
  now,
}: {
  conversation: ConversationSummary;
  wabaId?: string;
  linkWabaId?: string;
  selected: boolean;
  query?: string;
  now: number;
}) {
  const m = useMessages(conversationsMessages);
  const times = useTimes();
  const { waId, name, unreadCount, markedUnread, messageCount, lastMessage } = conversation;
  const unread = unreadCount > 0 || markedUnread;
  const Icon = TYPE_ICON[lastMessage.type] ?? MessageSquareTextIcon;
  const prefetch = () => prefetchThread(wabaId, waId, { items: [conversation], nextCursor: null });
  return (
    <li>
      <Link
        to="/conversations"
        search={{ wabaId: linkWabaId, waId, q: query }}
        aria-current={selected ? "true" : undefined}
        data-selected={selected}
        onMouseEnter={prefetch}
        onFocus={prefetch}
        className="block border-b border-(--line) px-4 py-3 outline-none transition-colors hover:bg-(--row-hover) focus-visible:ring-1 focus-visible:ring-ring data-[selected=true]:bg-(--tint-live) data-[selected=true]:shadow-[inset_2px_0_0_0_var(--mark)]"
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className={`truncate ${unread ? "font-semibold" : "font-medium"} text-foreground`}>
            {conversationTitle(waId, name)}
          </span>
          <time
            dateTime={exactUtc(lastMessage.at)}
            title={times.dateTime(lastMessage.at)}
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {relativeTime(lastMessage.at, now, m, times.zone)}
          </time>
        </span>
        <span className="mt-1 flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1.5">
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{previewOf(lastMessage, m)}</span>
          </span>
          {unreadCount > 0 ? (
            <span className="shrink-0 border border-(--tag-live-edge) bg-(--tag-live-bg) px-1.5 text-xs tabular-nums text-(color:--tag-live-ink)">
              {unreadCount}
              <span className="sr-only">{m.list.unread(unreadCount)}</span>
            </span>
          ) : markedUnread ? (
            <span className="size-2 shrink-0 bg-(--mark)">
              <span className="sr-only">{m.list.markedUnread}</span>
            </span>
          ) : (
            <span className="shrink-0 text-xs tabular-nums">
              {messageCount}
              <span className="sr-only">{m.list.messages(messageCount)}</span>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
