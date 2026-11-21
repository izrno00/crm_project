import type { ActivityEvent, EventType } from "@/lib/queries/dashboard";

// Pure helpers for the dashboard activity feed (DASH-5, PRD AI-27), kept apart from the
// server-only query so they can be unit-tested.

/** One `inquiry_events` row as the feed query selects it, with its inquiry and message embedded. */
export type ActivityFeedRow = {
  id: string;
  type: EventType;
  created_at: string;
  inquiry_id: string;
  inquiry:
    | { customer_name: string; subject: string }
    | { customer_name: string; subject: string }[]
    | null;
  message: { ai_job_id: string | null } | { ai_job_id: string | null }[] | null;
};

const one = <T>(value: T | T[] | null): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : value;

export function toActivityEvent(row: ActivityFeedRow): ActivityEvent {
  const inquiry = one(row.inquiry);
  const message = one(row.message);
  return {
    id: row.id,
    type: row.type,
    createdAt: row.created_at,
    inquiryId: row.inquiry_id,
    customerName: inquiry?.customer_name ?? "",
    subject: inquiry?.subject ?? "",
    byAi: Boolean(message?.ai_job_id),
  };
}

/** What a feed row shows: its event type, or "ai_replied" for a sent AI message (PRD AI-27).
 * Every other AI event, including a failed AI send, keeps its normal text. */
export type FeedEntryKind = EventType | "ai_replied";

export const feedEntryKind = (event: Pick<ActivityEvent, "type" | "byAi">): FeedEntryKind =>
  event.type === "reply_sent" && event.byAi ? "ai_replied" : event.type;
