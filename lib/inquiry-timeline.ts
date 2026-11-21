// Pure timeline logic for the inquiry detail page (Tech.md §11.4). No server-only import, so the
// server components and the unit tests share it.

import type { Database } from "@/lib/database.types";

export type AiJobKind = Database["public"]["Enums"]["ai_job_kind"];
export type AiJobStatus = Database["public"]["Enums"]["ai_job_status"];

/** Why an AI job was cancelled (DB.md §5.13). */
export const AI_CANCEL_REASONS = [
  "manual_reply",
  "manual_message",
  "customer_reply",
  "marked_answered",
  "archived",
  "owner_cancelled",
  "ai_turned_off",
  "business_suspended",
  "follow_ups_reduced",
] as const;
export type AiCancelReason = (typeof AI_CANCEL_REASONS)[number];

/** Why an AI job was skipped (DB.md §5.13): the AI chose not to write, the daily limit, a refusal. */
export const AI_SKIP_CODES = ["ai_decision", "daily_limit", "ai_refused"] as const;
export type AiSkipCode = (typeof AI_SKIP_CODES)[number];

/** A job that may still send: waiting, being written, or past the point of no return. */
const ACTIVE_JOB_STATUSES: readonly AiJobStatus[] = ["scheduled", "running", "sending"];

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
  /** Set when the AI runner wrote and sent it (PRD AI-21). */
  ai_job_id?: string | null;
};

export type EventInput = { id: string; type: string; created_at: string; actor_id?: string | null };

/** An `ai_jobs` row of the inquiry (DB.md §5.13). */
export type AiJobInput = {
  id: string;
  kind: AiJobKind;
  status: AiJobStatus;
  due_at: string;
  cancel_reason: string | null;
  skip_code: string | null;
  skip_reason: string | null;
  /**
   * Already the plain-language reason (mapped on the server with `describeAiError`), only for a
   * failed job without a message; otherwise null. The raw error never reaches the page.
   */
  error_message: string | null;
  finished_at: string | null;
  updated_at: string;
  created_at: string;
};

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
  /** Written and sent by AI (PRD DET-4g): which AI message it is. Null for the owner's own replies. */
  ai: AiJobKind | null;
  /**
   * A failed AI message that Flowdesk will try again on its own (its job is still pending, PRD
   * AI-24). False once the attempts are used up: then the failure is final.
   */
  aiRetrying: boolean;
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

/**
 * An AI message that was not sent and has no message of its own (PRD DET-4g, AI-19, AI-24, AI-25):
 * a centred chip at the time it ended. A job that has a message is shown by that message instead.
 */
export type TimelineAiJob = {
  kind: "ai_job";
  id: string;
  /** When the job ended (`finished_at`, or `updated_at` as a fallback). */
  createdAt: string;
  jobKind: AiJobKind;
  status: "skipped" | "cancelled" | "failed";
  /** For `skipped`. */
  skipCode: AiSkipCode | null;
  /** The AI's own short reason, only for `skipCode` `ai_decision`. Plain text. */
  skipReason: string | null;
  /** For `cancelled`. */
  cancelReason: AiCancelReason | null;
  /** For `failed`: the plain-language reason. */
  errorMessage: string | null;
};

/**
 * The AI message waiting to be sent, shown after the last entry rather than in time order (Tech.md
 * §11.4): `scheduled` (with Cancel), `running` (being written) or `sending` (going out now, can no
 * longer be cancelled). Only a job without a message: a retry of a failed AI message shows on that
 * message instead (`aiRetrying`).
 */
export type PendingAiJob = {
  id: string;
  kind: AiJobKind;
  status: "scheduled" | "running" | "sending";
  dueAt: string;
};

export type TimelineItem = TimelineMessage | TimelineEvent | TimelineAiJob;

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

function toTimelineMessage(
  message: MessageInput,
  now: number,
  customerEmail: string,
  jobsById: ReadonlyMap<string, AiJobInput>,
): TimelineMessage {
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
  const job = message.ai_job_id ? jobsById.get(message.ai_job_id) : undefined;
  const state = messageState(message, now);
  return {
    kind: "message",
    id: message.id,
    direction: "outbound",
    createdAt: message.created_at,
    sentAt: message.sent_at,
    state,
    content: message.content,
    bodyText: message.body_text,
    errorMessage: message.error_message,
    fromName: message.from_name,
    // Every AI message has its job (both belong to the inquiry); "reply" only guards a missing row.
    ai: message.ai_job_id ? (job?.kind ?? "reply") : null,
    aiRetrying: state === "failed" && !!job && ACTIVE_JOB_STATUSES.includes(job.status),
  };
}

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | null =>
  value !== null && (values as readonly string[]).includes(value) ? (value as T) : null;

/** The AI jobs that some message already shows (sent, failed, or being retried). */
const jobsWithMessage = (messages: readonly MessageInput[]) =>
  new Set(messages.flatMap((message) => (message.ai_job_id ? [message.ai_job_id] : [])));

function toTimelineAiJob(job: AiJobInput): TimelineAiJob[] {
  if (job.status !== "skipped" && job.status !== "cancelled" && job.status !== "failed") return [];
  const skipCode = job.status === "skipped" ? oneOf(AI_SKIP_CODES, job.skip_code) : null;
  return [
    {
      kind: "ai_job",
      id: job.id,
      createdAt: job.finished_at ?? job.updated_at,
      jobKind: job.kind,
      status: job.status,
      skipCode,
      skipReason: skipCode === "ai_decision" ? job.skip_reason?.trim() || null : null,
      cancelReason: job.status === "cancelled" ? oneOf(AI_CANCEL_REASONS, job.cancel_reason) : null,
      errorMessage: job.status === "failed" ? job.error_message : null,
    },
  ];
}

/**
 * Merges the owner's replies and the customer's replies with the status events (archived,
 * restored, marked answered / unanswered) and the AI jobs that ended without a message (skipped,
 * cancelled, failed), oldest first. `reply_sent`, `reply_failed` and `customer_replied` events are
 * left out on purpose: the message bubble already shows them (they appear in the dashboard feed
 * instead). `customerEmail` is the inquiry's customer address, to flag customer replies sent from
 * another address. A pending AI job is not part of the list (`pendingAiJob`).
 */
export function buildTimeline(
  messages: MessageInput[],
  events: EventInput[],
  now: number,
  customerEmail = "",
  aiJobs: AiJobInput[] = [],
): TimelineItem[] {
  const jobsById = new Map(aiJobs.map((job) => [job.id, job]));
  const shown = jobsWithMessage(messages);
  const items: TimelineItem[] = [
    ...messages.map((message) => toTimelineMessage(message, now, customerEmail, jobsById)),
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
    ...aiJobs.flatMap((job) => (shown.has(job.id) ? [] : toTimelineAiJob(job))),
  ];

  // Array.prototype.sort is stable, so items at the same instant keep the order messages, events,
  // AI jobs.
  return items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

/**
 * The AI message still to come, if any (PRD DET-4g): a `scheduled`, `running` or `sending` job
 * that has no message yet. At most one is pending at a time (each follow-up is scheduled only once
 * the previous message is sent); should there be more, the one due first.
 */
export function pendingAiJob(aiJobs: readonly AiJobInput[], messages: readonly MessageInput[]): PendingAiJob | null {
  const shown = jobsWithMessage(messages);
  const pending = aiJobs
    .filter((job) => ACTIVE_JOB_STATUSES.includes(job.status) && !shown.has(job.id))
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime())[0];
  if (!pending) return null;
  return {
    id: pending.id,
    kind: pending.kind,
    status: pending.status as PendingAiJob["status"],
    dueAt: pending.due_at,
  };
}

/**
 * The side of the chat window an entry sits on (`groupThread`): the customer's replies on the
 * left, the owner's and the AI's messages on the right (PRD DET-4g), status events and AI chips
 * centred (`null`).
 */
export function timelineSide(item: TimelineItem): ThreadSlot["side"] {
  if (item.kind !== "message") return null;
  return item.direction === "inbound" ? "customer" : "owner";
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

/**
 * One entry of the conversation, in order: a message on one side, or a status event (`side: null`).
 * `ai` marks an AI message: it sits on the owner's side but never groups with the owner's own
 * messages, so its "Sent by AI" line always shows (agreed 2026-11-21).
 */
export type ThreadSlot = { side: "customer" | "owner" | null; day: string; ai?: boolean };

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
 * day with nothing between them, and either all AI messages or none. The "New" marker is placed on the client and also ends a group;
 * `ThreadView` handles that, because the marker is captured there once.
 */
export function groupThread(slots: readonly ThreadSlot[]): ThreadSlotLayout[] {
  return slots.map((slot, i) => {
    const previous = slots[i - 1];
    const next = slots[i + 1];
    return {
      dayStart: !previous || previous.day !== slot.day,
      groupEnd:
        slot.side === null ||
        !next ||
        next.side !== slot.side ||
        next.day !== slot.day ||
        !!next.ai !== !!slot.ai,
    };
  });
}
