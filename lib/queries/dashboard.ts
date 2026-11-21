import "server-only";
import { cache } from "react";
import { toActivityEvent } from "@/lib/activity-feed";
import { requireBusiness } from "@/lib/dal";

// Dashboard reads (Tech.md §11.2). Every query runs with the signed-in owner's own client, so
// Row Level Security limits it to their business. Nothing here is cached across requests
// (Tech.md §3); `cache()` only de-duplicates calls within one request.

export type InquiryStatus = "new" | "awaiting" | "answered";

export const toStatus = (value: string | null): InquiryStatus =>
  value === "answered" || value === "awaiting" ? value : "new";

export type DashboardStats = {
  total: number;
  new: number;
  awaiting: number;
  answered: number;
  unread: number;
};

// Shared by the stat cards, the empty-state check and the sidebar's unread badge.
export const getDashboardStats = cache(async (): Promise<DashboardStats> => {
  const { supabase, business } = await requireBusiness();
  const { data, error } = await supabase
    .rpc("get_dashboard_stats", { p_business_id: business.id })
    .single();
  if (error) throw error;
  return {
    total: Number(data.total),
    new: Number(data.new),
    awaiting: Number(data.awaiting),
    answered: Number(data.answered),
    unread: Number(data.unread),
  };
});

export type ActivityDay = { day: string; inquiries: number };

// Inquiries per day for the last 7 days, in the business timezone, ending today. That always
// covers the current Monday to Sunday week, which `currentWeek()` picks out. Archived ones are left out.
export const getInquiryActivity = cache(async (): Promise<ActivityDay[]> => {
  const { supabase, business } = await requireBusiness();
  const { data, error } = await supabase.rpc("get_inquiry_activity", {
    p_business_id: business.id,
    p_days: 7,
  });
  if (error) throw error;
  return (data ?? []).map((row) => ({ day: row.day, inquiries: Number(row.inquiries) }));
});

export type InquirySummary = {
  id: string;
  customerName: string;
  subject: string;
  createdAt: string;
  /** The latest sent reply or customer reply, else `createdAt` (PRD LIST-1). */
  lastActivityAt: string;
  /** Sent replies and customer replies, not counting the original inquiry. */
  messageCount: number;
  /** The customer's latest message: when the inquiry started waiting for an answer (DASH-4). */
  waitingSince: string;
  status: InquiryStatus;
  isUnread: boolean;
};

const SUMMARY_COLUMNS =
  "id, customer_name, subject, created_at, last_activity_at, last_customer_message_at, message_count, status, is_unread";

type SummaryRow = {
  id: string | null;
  customer_name: string | null;
  subject: string | null;
  created_at: string | null;
  last_activity_at: string | null;
  last_customer_message_at: string | null;
  message_count: number | null;
  status: string | null;
  is_unread: boolean | null;
};

export const toSummary = (row: SummaryRow): InquirySummary | null =>
  row.id && row.created_at
    ? {
        id: row.id,
        customerName: row.customer_name ?? "",
        subject: row.subject ?? "",
        createdAt: row.created_at,
        lastActivityAt: row.last_activity_at ?? row.created_at,
        messageCount: row.message_count ?? 0,
        waitingSince: row.last_customer_message_at ?? row.created_at,
        status: toStatus(row.status),
        isUnread: row.is_unread ?? false,
      }
    : null;

const present =(items: (InquirySummary | null)[]) =>
  items.filter((item): item is InquirySummary => item !== null);

// The 5 most recent non-archived inquiries (DASH-3).
export async function getRecentInquiries(): Promise<InquirySummary[]> {
  const { supabase, business } = await requireBusiness();
  const { data, error } = await supabase
    .from("inquiries_view")
    .select(SUMMARY_COLUMNS)
    .eq("business_id", business.id)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw error;
  return present((data ?? []).map(toSummary));
}

// The 3 unanswered, non-archived inquiries that have waited longest (DASH-4). Includes New and
// Awaiting response, and conversations a customer reply reopened. Ordered by the customer's latest
// message, oldest first (the inquiries_waiting_idx index). Three rows fit the card without scrolling.
export async function getNeedsAttention(): Promise<InquirySummary[]> {
  const { supabase, business } = await requireBusiness();
  const { data, error } = await supabase
    .from("inquiries_view")
    .select(SUMMARY_COLUMNS)
    .eq("business_id", business.id)
    .is("answered_at", null)
    .is("archived_at", null)
    .order("last_customer_message_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(3);
  if (error) throw error;
  return present((data ?? []).map(toSummary));
}

export type EventType =
  | "received"
  | "reply_sent"
  | "reply_failed"
  | "marked_answered"
  | "marked_unanswered"
  | "archived"
  | "restored"
  | "customer_replied";

export type ActivityEvent = {
  id: string;
  type: EventType;
  createdAt: string;
  inquiryId: string;
  customerName: string;
  subject: string;
  /** The event's message was written by the AI (`messages.ai_job_id` is set; PRD AI-27). */
  byAi: boolean;
};

// The last 6 events for the business (DASH-5). Six rows is what fits the card without scrolling.
// The event's message is embedded for its `ai_job_id`, so a sent AI message reads "AI replied to
// {name}" (PRD AI-27, Tech.md §11.2).
export async function getActivityFeed(): Promise<ActivityEvent[]> {
  const { supabase, business } = await requireBusiness();
  const { data, error } = await supabase
    .from("inquiry_events")
    .select(
      "id, type, created_at, inquiry_id, inquiry:inquiries(customer_name, subject), message:messages(ai_job_id)",
    )
    .eq("business_id", business.id)
    .order("created_at", { ascending: false })
    .limit(6);
  if (error) throw error;

  return (data ?? []).map(toActivityEvent);
}
