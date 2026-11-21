import "server-only";
import { describeAiError } from "@/lib/ai/errors";
import { requireBusiness } from "@/lib/dal";
import { describeSendError } from "@/lib/email/send-errors";
import {
  buildTimeline,
  firstNewMessageId,
  pendingAiJob,
  TIMELINE_EVENT_TYPES,
  type PendingAiJob,
  type TimelineItem,
} from "@/lib/inquiry-timeline";
import { toStatus, type InquiryStatus } from "@/lib/queries/dashboard";
import { requestTime } from "@/lib/time";
import { idSchema } from "@/lib/validation";

// Inquiry detail reads (Tech.md §11.4). Every query runs with the signed-in owner's own client, so
// Row Level Security limits it to their business. Nothing here is cached across requests (Tech.md §3).

export type InquiryDetail = {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  subject: string;
  message: string;
  createdAt: string;
  /** The latest sent reply or customer reply, else when the inquiry arrived (PRD LIST-1). */
  lastActivityAt: string;
  status: InquiryStatus;
  isUnread: boolean;
  isArchived: boolean;
  answeredManually: boolean;
  /**
   * A sent reply answers the customer's latest message (written at or after it, PRD REP-10).
   * Hides "Mark as unanswered" (STAT-3).
   */
  hasSentReply: boolean;
  /** The connected website it came from; null when that website was removed. */
  sourceName: string | null;
  timeline: TimelineItem[];
  /** The AI message still to come, shown after the last entry with Cancel (PRD DET-4g). */
  pendingAiJob: PendingAiJob | null;
  /** The customer reply the "New" marker goes before, if any (PRD DET-4c). */
  firstNewMessageId: string | null;
  /** For the "Delete customer" dialog: everything that would be removed with the customer. */
  customerInquiryCount: number;
  customerMessageCount: number;
  /** The request time, for the "Today" / "Yesterday" day chips in the conversation (PRD DET-4a). */
  now: number;
};

const DETAIL_COLUMNS =
  "id, customer_id, customer_name, customer_email, subject, message, created_at, last_activity_at, last_customer_message_at, seen_until, status, is_unread, is_archived, answered_manually, source_id";

// The inquiry with its replies and status events, or null when it does not exist, belongs to
// another business (RLS hides it) or the id is not a valid uuid. The caller turns null into a 404.
export async function getInquiryDetail(id: string): Promise<InquiryDetail | null> {
  if (!idSchema.safeParse(id).success) return null;
  const { supabase, business } = await requireBusiness();

  const [inquiry, messages, events, sources, aiJobs] = await Promise.all([
    supabase
      .from("inquiries_view")
      .select(DETAIL_COLUMNS)
      .eq("business_id", business.id)
      .eq("id", id)
      .maybeSingle(),
    // Both directions: the owner's replies and the customer's replies (PRD DET-4).
    supabase
      .from("messages")
      .select(
        "id, direction, status, created_at, last_attempt_at, sent_at, received_at, content, body_text, error_message, from_name, from_email, attachment_names, is_truncated, ai_job_id",
      )
      .eq("business_id", business.id)
      .eq("inquiry_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("inquiry_events")
      .select("id, type, created_at, actor_id")
      .eq("business_id", business.id)
      .eq("inquiry_id", id)
      .in("type", [...TIMELINE_EVENT_TYPES])
      .order("created_at", { ascending: true }),
    supabase.from("inquiry_sources").select("id, name").eq("business_id", business.id),
    // The inquiry's AI messages: scheduled, skipped, cancelled, failed or sent (PRD DET-4g). Owners
    // can read them but never write them (DB.md §5.13).
    supabase
      .from("ai_jobs")
      .select("id, kind, status, due_at, cancel_reason, skip_code, skip_reason, error_message, finished_at, updated_at, created_at")
      .eq("business_id", business.id)
      .eq("inquiry_id", id)
      .order("created_at", { ascending: true }),
  ]);

  if (inquiry.error) throw inquiry.error;
  if (messages.error) throw messages.error;
  if (events.error) throw events.error;
  if (sources.error) throw sources.error;
  if (aiJobs.error) throw aiJobs.error;

  const row = inquiry.data;
  if (!row?.id || !row.customer_id || !row.created_at) return null;

  const [inquiryCount, messageCount] = await Promise.all([
    supabase
      .from("inquiries")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("customer_id", row.customer_id),
    supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("customer_id", row.customer_id),
  ]);
  if (inquiryCount.error) throw inquiryCount.error;
  if (messageCount.error) throw messageCount.error;

  // Read after the session check and the queries, so the time is only taken at request time (lib/time.ts).
  const now = requestTime();
  // A failed reply shows a plain-language reason. The provider's raw error is mapped here, on the
  // server, so it never reaches the page (Tech.md §9.1). The same holds for AI messages: a failed
  // AI message has a provider error, and a failed AI job without a message has an AI error.
  const messageRows = (messages.data ?? []).map((m) => ({
    ...m,
    error_message: m.status === "failed" ? describeSendError(m.error_message) : null,
  }));
  const jobsWithMessage = new Set(messageRows.map((m) => m.ai_job_id));
  const aiJobRows = (aiJobs.data ?? []).map((job) => ({
    ...job,
    error_message:
      job.status === "failed" && !jobsWithMessage.has(job.id) ? describeAiError(job.error_message) : null,
  }));
  const customerName = row.customer_name ?? "";
  const customerEmail = row.customer_email ?? "";
  const isUnread = row.is_unread ?? false;
  const clock = new Date(row.last_customer_message_at ?? row.created_at).getTime();
  const timeline = buildTimeline(messageRows, events.data ?? [], now, customerEmail, aiJobRows);

  return {
    id: row.id,
    customerId: row.customer_id,
    customerName,
    customerEmail,
    subject: row.subject ?? "",
    message: row.message ?? "",
    createdAt: row.created_at,
    lastActivityAt: row.last_activity_at ?? row.created_at,
    status: toStatus(row.status),
    isUnread,
    isArchived: row.is_archived ?? false,
    answeredManually: row.answered_manually ?? false,
    // The answering-reply rule (Tech.md §9.2): sent, and written at or after the customer's latest message.
    hasSentReply: messageRows.some(
      (m) => m.direction === "outbound" && m.status === "sent" && new Date(m.created_at).getTime() >= clock,
    ),
    sourceName: (sources.data ?? []).find((s) => s.id === row.source_id)?.name ?? null,
    timeline,
    pendingAiJob: pendingAiJob(aiJobRows, messageRows),
    firstNewMessageId: firstNewMessageId(timeline, isUnread, row.seen_until),
    customerInquiryCount: inquiryCount.count ?? 0,
    customerMessageCount: messageCount.count ?? 0,
    now,
  };
}
