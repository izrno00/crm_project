// Pure timeline logic for the inquiry detail page (Tech.md §11.4). No server-only import, so the
// server components and the unit tests share it.

/** A `sending` message older than this means the process died mid-send (Tech.md §9.1). */
export const SENDING_STALE_MS = 2 * 60 * 1000;

export const TIMELINE_EVENT_TYPES = [
  "marked_answered",
  "marked_unanswered",
  "archived",
  "restored",
] as const;
export type TimelineEventType = (typeof TIMELINE_EVENT_TYPES)[number];

/** What the UI shows for a reply. `unknown` = stuck in `sending`, check before retrying. */
export type MessageState = "sent" | "failed" | "sending" | "unknown";

export type MessageInput = {
  id: string;
  /** Defaults to `inbound` for `received` rows and `outbound` otherwise. */
  direction?: "outbound" | "inbound";
  status: "sending" | "sent" | "failed" | "received";
  created_at: string;
  last_attempt_at: string | null;
  sent_at: string | null;
  /** Inbound: when Resend received it. */
  received_at?: string | null;
  content: string;
  body_text: string;
  error_message: string | null;
  from_name: string | null;
  from_email?: string | null;
  attachment_names?: string[] | null;
  is_truncated?: boolean | null;
};

export type EventInput = { id: string; type: string; created_at: string; actor_id?: string | null };

/** The owner's reply: a right bubble. */
export type TimelineOutbound = {
  kind: "message";
  id: string;
  direction: "outbound";
  createdAt: string;
  /** When the provider accepted it, if it did. */
  sentAt: string | null;
  state: MessageState;
  content: string;
  /** The full email as sent: content, signature and the quoted message. */
  bodyText: string;
  errorMessage: string | null;
  fromName: string | null;
};

/** A customer reply imported from email (PRD IN-1): a left bubble. */
export type TimelineInbound = {
  kind: "message";
  id: string;
  direction: "inbound";
  /** When it was received. */
  createdAt: string;
  state: "received";
  /** The new text, without the quoted conversation. May be empty (attachments only). */
  content: string;
  /** The full email as plain text. */
  bodyText: string;
  fromName: string | null;
  fromEmail: string;
  /** Sent from an address other than the inquiry's customer email (PRD IN-3). */
  differentSender: boolean;
  /** Attachments that were not imported (PRD IN-7). */
  attachmentNames: string[];
  /** Shortened because it was very long (PRD IN-9). */
  isTruncated: boolean;
};

export type TimelineMessage = TimelineOutbound | TimelineInbound;

export type TimelineEvent = {
  kind: "event";
  id: string;
  createdAt: string;
  type: TimelineEventType;
  /** A `restored` event without an actor: restored automatically because the customer replied. */
  automatic: boolean;
};

export type TimelineItem = TimelineMessage | TimelineEvent;

const isTimelineEvent = (type: string): type is TimelineEventType =>
  (TIMELINE_EVENT_TYPES as readonly string[]).includes(type);

export function messageState(
  message: Pick<MessageInput, "status" | "created_at" | "last_attempt_at">,
  now: number,
): MessageState {
  if (message.status === "sent") return "sent";
  if (message.status === "failed") return "failed";
  const since = new Date(message.last_attempt_at ?? message.created_at).getTime();
  return now - since > SENDING_STALE_MS ? "unknown" : "sending";
}

const isInbound = (message: MessageInput) =>
  message.direction ? message.direction === "inbound" : message.status === "received";

function toTimelineMessage(message: MessageInput, now: number, customerEmail: string): TimelineMessage {
  if (isInbound(message)) {
    const fromEmail = message.from_email ?? "";
    return {
      kind: "message",
      id: message.id,
      direction: "inbound",
      createdAt: message.received_at ?? message.created_at,
      state: "received",
      content: message.content,
      bodyText: message.body_text,
      fromName: message.from_name,
      fromEmail,
      differentSender:
        !!fromEmail && !!customerEmail && fromEmail.toLowerCase() !== customerEmail.toLowerCase(),
      attachmentNames: message.attachment_names ?? [],
      isTruncated: message.is_truncated ?? false,
    };
  }
  return {
    kind: "message",
    id: message.id,
    direction: "outbound",
    createdAt: message.created_at,
    sentAt: message.sent_at,
    state: messageState(message, now),
    content: message.content,
    bodyText: message.body_text,
    errorMessage: message.error_message,
    fromName: message.from_name,
  };
}

/**
 * Merges the owner's replies and the customer's replies with the status events (archived,
 * restored, marked answered / unanswered), oldest first. `reply_sent`, `reply_failed` and
 * `customer_replied` events are left out on purpose: the message bubble already shows them (they
 * appear in the dashboard feed instead). `customerEmail` is the inquiry's customer address, to
 * flag customer replies sent from another address.
 */
export function buildTimeline(
  messages: MessageInput[],
  events: EventInput[],
  now: number,
  customerEmail = "",
): TimelineItem[] {
  const items: TimelineItem[] = [
    ...messages.map((message) => toTimelineMessage(message, now, customerEmail)),
    ...events.flatMap((event): TimelineEvent[] =>
      isTimelineEvent(event.type)
        ? [
            {
              kind: "event",
              id: event.id,
              createdAt: event.created_at,
              type: event.type,
              automatic: event.type === "restored" && !event.actor_id,
            },
          ]
        : [],
    ),
  ];

  // Array.prototype.sort is stable, so items at the same instant keep messages-before-events order.
  return items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

/**
 * The customer reply the "New" marker goes before (PRD DET-4c): when the inquiry is unread, the
 * first customer reply received after the owner last had it open (`seenUntil`), or the first
 * customer reply at all when they never opened it. Null otherwise.
 */
export function firstNewMessageId(
  items: readonly TimelineItem[],
  isUnread: boolean,
  seenUntil: string | null,
): string | null {
  if (!isUnread) return null;
  const since = seenUntil ? new Date(seenUntil).getTime() : -Infinity;
  const first = items.find(
    (item) =>
      item.kind === "message" && item.direction === "inbound" && new Date(item.createdAt).getTime() > since,
  );
  return first?.id ?? null;
}

/** A thread starts collapsed once it has more than this many messages (the original included). */
export const COLLAPSE_ABOVE = 6;
/** How many of the latest messages a collapsed thread keeps visible. */
export const VISIBLE_LATEST = 4;

export type CollapsedRange = {
  /** The first hidden entry. */
  from: number;
  /** The entry where the thread shows again (exclusive end of the hidden part). */
  to: number;
  /** How many messages are hidden. Status events in the hidden part are not counted. */
  hiddenMessages: number;
};

/**
 * Which part of a long thread starts collapsed (PRD DET-4a, Tech.md §11.4). `entries` is the thread
 * in order: each entry's message number (0 = the original inquiry, then 1, 2, …), or null for a
 * status event. With more than 6 messages, everything between the original and the latest 4
 * messages is hidden, status events included. The first new message (behind the "New" marker) and
 * everything after it are never hidden. Returns null when nothing needs hiding.
 */
export function collapseRange(
  entries: readonly (number | null)[],
  firstNewMessage: number | null = null,
): CollapsedRange | null {
  const messages = entries.filter((entry) => entry !== null).length;
  if (messages <= COLLAPSE_ABOVE) return null;

  let lastHidden = messages - VISIBLE_LATEST - 1;
  if (firstNewMessage !== null) lastHidden = Math.min(lastHidden, firstNewMessage - 1);
  if (lastHidden < 1) return null;

  const from = entries.indexOf(0) + 1;
  const to = entries.indexOf(lastHidden + 1);
  if (from < 1 || to <= from) return null;
  return { from, to, hiddenMessages: lastHidden };
}
