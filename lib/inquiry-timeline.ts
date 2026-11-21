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

/** One entry of the conversation, in order: a message on one side, or a status event (`side: null`). */
export type ThreadSlot = { side: "customer" | "owner" | null; day: string };

export type ThreadSlotLayout = {
  /** A day chip goes before this entry: the first entry, or the first of a new calendar day. */
  dayStart: boolean;
  /**
   * The last message of its group (PRD DET-4f): the next entry is on the other side, is a status
   * event, starts a new day, or there is none. Only the last message of a group shows its time /
   * status line. Always true for status events.
   */
  groupEnd: boolean;
};

/**
 * Day chips and message groups for the chat window (PRD DET-4a, DET-4f; Tech.md §11.4). `slots` is
 * the thread in order, each with its side and its calendar day in the business timezone
 * (`calendarDay()` in lib/format.ts). A group is consecutive messages from the same side on the same
 * day with nothing between them. The "New" marker is placed on the client and also ends a group;
 * `ThreadView` handles that, because the marker is captured there once.
 */
export function groupThread(slots: readonly ThreadSlot[]): ThreadSlotLayout[] {
  return slots.map((slot, i) => {
    const previous = slots[i - 1];
    const next = slots[i + 1];
    return {
      dayStart: !previous || previous.day !== slot.day,
      groupEnd: slot.side === null || !next || next.side !== slot.side || next.day !== slot.day,
    };
  });
}
