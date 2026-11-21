import "server-only";
import { randomUUID } from "node:crypto";
import { AiGenerationError, formatAiError } from "@/lib/ai/errors";
import { generateAiMessage } from "@/lib/ai/generate";
import { aiTaskForJob } from "@/lib/ai/prompt";
import { MAX_AI_ATTEMPTS, aiDailyLimit, planClaimedJob, preCheck, retryDelayMinutes } from "@/lib/ai/schedule";
import { aiBusinessInfoFromRow } from "@/lib/ai/settings";
import type { Database, Tables } from "@/lib/database.types";
import {
  composeReplyEmail,
  deliverReply,
  recordDelivery,
  type Delivery,
  type OutgoingReply,
} from "@/lib/email/outgoing-reply";
import { formatProviderError } from "@/lib/email/send-errors";
import { formatAddress, resolveSender, senderEnvFromProcess } from "@/lib/email/sender";
import { createAdminClient } from "@/utils/supabase/admin";

// The AI runner (Tech.md §18.4). The cron route calls `runDueAiJobs()` once a minute: it claims
// the due AI jobs, writes each message with Claude and sends it exactly like a manual reply
// (PRD AI-21). The database decides what is scheduled and cancels jobs when the owner or the
// customer acts (DB.md §7.4); every job update here is guarded by the status this code expects,
// so a cancel that lands in between always wins, until a message has been saved and handed to the
// provider (the point of no return, Tech.md §18.3). Uses the admin client: there is no signed-in
// user, and the route is authorised by CRON_SECRET instead (Tech.md §5.1 use 7). Logs carry ids
// and outcome codes only, never addresses, inquiry text or AI text (Tech.md §14).

type Admin = ReturnType<typeof createAdminClient>;
type Job = Tables<"ai_jobs">;
type JobStatus = Database["public"]["Enums"]["ai_job_status"];

/** Jobs claimed per call of `claim_ai_jobs`. They are worked on in parallel. */
const BATCH_SIZE = 10;
/** Stop claiming new jobs after this long, so a run ends within the route's maximum duration. */
const RUN_BUDGET_MS = 4 * 60_000;
/** The lease while sending, the same as a claim's (DB.md §7.2). */
const SENDING_LEASE_MS = 5 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

const MESSAGE_COLUMNS =
  "id, direction, status, rfc_message_id, content, from_name, received_at, created_at, sent_at, attempt_count, ai_job_id, to_email, subject, body_html, body_text, in_reply_to, references_header, from_email, reply_to_email, bcc_email";

export type RunSummary = { claimed: number; outcomes: Record<string, number>; ms: number };

/**
 * Claims due jobs in batches until none are left or the time budget is used up. One job's failure
 * never stops the others. Never throws.
 */
export async function runDueAiJobs(): Promise<RunSummary> {
  const started = Date.now();
  const summary: RunSummary = { claimed: 0, outcomes: {}, ms: 0 };

  try {
    const admin = createAdminClient();
    while (Date.now() - started < RUN_BUDGET_MS) {
      const { data: jobs, error } = await admin.rpc("claim_ai_jobs", { p_limit: BATCH_SIZE });
      if (error) {
        console.error("[ai-runner] claim failed", { code: error.code });
        break;
      }
      if (!jobs?.length) break;

      summary.claimed += jobs.length;
      const outcomes = await Promise.all(jobs.map((job) => runJob(admin, job)));
      for (const outcome of outcomes) summary.outcomes[outcome] = (summary.outcomes[outcome] ?? 0) + 1;
    }
  } catch (error) {
    console.error("[ai-runner] run failed", { error: error instanceof Error ? error.name : "unknown" });
  }

  summary.ms = Date.now() - started;
  if (summary.claimed > 0) console.info("[ai-runner] run finished", summary);
  return summary;
}

/** One claimed job, with its own error handling. Returns an outcome code for the logs. */
async function runJob(admin: Admin, job: Job): Promise<string> {
  const ids = { jobId: job.id, inquiryId: job.inquiry_id, attempt: job.attempt_count };
  let outcome: string;
  try {
    outcome = await processJob(admin, job);
  } catch (error) {
    // An AI error's message is safe to store (it never contains customer or AI text); anything
    // else is stored by name only.
    const stored =
      error instanceof AiGenerationError
        ? error.message
        : formatAiError({ code: "runner_error", detail: error instanceof Error ? error.name : "unknown" });
    const code = error instanceof AiGenerationError ? error.code : "runner_error";
    // The job is either still "running" or already "sending" (the point of no return was passed
    // and the message row exists, so a retry resends that row instead of writing a new one).
    const released = await releaseAfterFailure(admin, job, ["running", "sending"], stored).catch(() => "release_failed");
    outcome = `${code}:${released}`;
  }
  console.info("[ai-runner] job", { ...ids, kind: job.kind, outcome });
  return outcome;
}

async function processJob(admin: Admin, claimed: Job): Promise<string> {
  let job = claimed;
  // 1. Load everything the job needs.
  const [inquiryRes, businessRes, settingsRes, messagesRes] = await Promise.all([
    admin
      .from("inquiries")
      .select("id, customer_id, customer_name, customer_email, subject, message, created_at, archived_at, reply_token")
      .eq("id", job.inquiry_id)
      .eq("business_id", job.business_id)
      .maybeSingle(),
    admin.from("businesses").select("*").eq("id", job.business_id).maybeSingle(),
    admin.from("business_ai_settings").select("*").eq("business_id", job.business_id).maybeSingle(),
    admin
      .from("messages")
      .select(MESSAGE_COLUMNS)
      .eq("business_id", job.business_id)
      .eq("inquiry_id", job.inquiry_id)
      .order("created_at", { ascending: true }),
  ]);
  for (const res of [inquiryRes, businessRes, settingsRes, messagesRes]) {
    if (res.error) throw new Error(`load failed (${res.error.code})`);
  }
  const inquiry = inquiryRes.data;
  const business = businessRes.data;
  const settings = settingsRes.data;
  const messages = messagesRes.data ?? [];
  // The job cascades away with its inquiry or business, so this only happens mid-delete.
  if (!inquiry || !business || !settings) throw new Error("missing rows");

  const existing = messages.find((message) => message.ai_job_id === job.id) ?? null;
  const plan = planClaimedJob({
    jobStatus: job.status === "sending" ? "sending" : "running",
    messageStatus: existing?.status ?? null,
    attemptCount: job.attempt_count,
  });

  // The trigger marks the job sent in the same transaction as its message, so this should never
  // happen; finish the job instead of sending twice.
  if (plan === "finish_sent") {
    return (await finishJob(admin, job, { status: "sent" }, ["running", "sending"])) ? "already_sent" : "gone";
  }

  // A message stuck in "sending" after its last attempt: give up instead of resending for ever.
  if (plan === "give_up") return giveUpUnconfirmed(admin, job, existing!.id);

  // A job reclaimed in "sending" (it stays "sending", DB.md §7.2) with nothing in flight: the run
  // stopped before saving its message, or after a failure was recorded. Nothing went out, so it
  // goes back to "running" (cancellable again) and takes the normal path.
  if (plan === "restart") {
    const { data: restarted, error: restartError } = await admin
      .from("ai_jobs")
      .update({ status: "running" })
      .eq("id", job.id)
      .eq("status", "sending")
      .select("id");
    if (restartError) throw new Error(`could not restart the job (${restartError.code})`);
    if (!restarted?.length) return "gone";
    job = { ...job, status: "running" };
  }

  // A message still "sending" was interrupted mid-send: it is past the point of no return
  // (Tech.md §18.3), so it is resent with the same idempotency key and the same payload, and Resend
  // never sends it twice.
  const stuck = plan === "resend" ? existing : null;

  if (!stuck) {
    if (job.attempt_count > MAX_AI_ATTEMPTS) {
      // Only reachable when earlier attempts were cut off before they could record a failure.
      const error = job.error_message ?? formatAiError({ code: "runner_error", detail: "too many attempts" });
      const released = await releaseAfterFailure(admin, job, ["running"], error);
      return `attempts_exhausted:${released}`;
    }

    // 2. Pre-checks (Tech.md §18.4). The daily limit counts AI messages created, so it only stops
    // a new message, never a retry of one that already exists.
    let aiMessagesLast24h = 0;
    if (!existing) {
      const { count, error } = await admin
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("business_id", job.business_id)
        .not("ai_job_id", "is", null)
        .gt("created_at", new Date(Date.now() - DAY_MS).toISOString());
      if (error) throw new Error(`daily count failed (${error.code})`);
      aiMessagesLast24h = count ?? 0;
    }
    const check = preCheck({
      kind: job.kind,
      businessStatus: business.status,
      aiEnabled: settings.enabled,
      followUpCount: settings.follow_up_count,
      archived: inquiry.archived_at !== null,
      aiMessagesLast24h,
      dailyLimit: aiDailyLimit(),
    });
    if (check !== "continue") {
      if ("cancel" in check) {
        const done = await finishJob(admin, job, { status: "cancelled", cancel_reason: check.cancel });
        return done ? `cancelled:${check.cancel}` : "gone";
      }
      const done = await finishJob(admin, job, { status: "skipped", skip_code: check.skip });
      return done ? `skipped:${check.skip}` : "gone";
    }
  }

  // 4. Write the text (only when no message exists yet).
  let body: string | null = null;
  if (!existing) {
    const sentMessages = messages
      .filter((message) => message.direction === "outbound" && message.status === "sent")
      .map((message) => ({ sentAt: message.sent_at ?? message.created_at, text: message.content }));
    const outcome = await generateAiMessage({
      businessName: business.name,
      timeZone: business.timezone,
      info: aiBusinessInfoFromRow(settings),
      task: aiTaskForJob(job.kind, settings.follow_up_count),
      inquiry: {
        customerName: inquiry.customer_name,
        subject: inquiry.subject,
        message: inquiry.message,
        receivedAt: inquiry.created_at,
      },
      sentMessages,
      now: new Date(),
      logIds: { jobId: job.id, inquiryId: job.inquiry_id, businessId: job.business_id },
    });
    if (outcome.kind === "skip") {
      const done = await finishJob(admin, job, {
        status: "skipped",
        skip_code: "ai_decision",
        skip_reason: outcome.reason.slice(0, 300),
      });
      return done ? "skipped:ai_decision" : "gone";
    }
    if (outcome.kind === "refused") {
      const done = await finishJob(admin, job, { status: "skipped", skip_code: "ai_refused" });
      return done ? "skipped:ai_refused" : "gone";
    }
    body = outcome.body;
  }

  // 5. The point of no return: once "sending", nothing cancels the job (Tech.md §18.3). No row
  // means it was cancelled meanwhile (an owner or customer reply, Cancel, AI turned off), and
  // nothing is sent. A stuck message is already past that point: its lease is renewed and it is
  // resent even then; if its job was cancelled in the moment after the claim, the database records
  // the delivered message as sent and schedules no follow-up (DB.md §7.4).
  const { data: moved, error: moveError } = await admin
    .from("ai_jobs")
    .update({ status: "sending", locked_until: new Date(Date.now() + SENDING_LEASE_MS).toISOString() })
    .eq("id", job.id)
    .in("status", stuck ? ["running", "sending"] : ["running"])
    .select("id");
  if (moveError) throw new Error(`could not start sending (${moveError.code})`);
  if (!moved?.length && !stuck) return "cancelled_meanwhile";

  // 6. Send.
  let delivery: Delivery;
  if (stuck) {
    delivery = await deliverReply(storedEmail(stuck, null), `${stuck.id}:${stuck.attempt_count}`, stuck.id);
  } else if (existing) {
    // A message that failed: claim another attempt the way Retry does (PRD REP-9), with the
    // business's current sender settings and the inquiry's reply address.
    const sender = resolveSender(business, senderEnvFromProcess(), inquiry.reply_token);
    const attempt = existing.attempt_count + 1;
    const { data: claimed, error: claimError } = await admin
      .from("messages")
      .update({
        status: "sending",
        attempt_count: attempt,
        last_attempt_at: new Date().toISOString(),
        from_name: sender.fromName,
        from_email: sender.fromEmail,
        reply_to_email: sender.replyTo,
        bcc_email: sender.bcc,
      })
      .eq("id", existing.id)
      .eq("status", existing.status)
      .eq("attempt_count", existing.attempt_count)
      .select("id");
    if (claimError || !claimed?.length) throw new Error(`could not claim the message (${claimError?.code ?? "changed"})`);
    delivery = await deliverReply(
      storedEmail(existing, { from: sender.from, replyTo: sender.replyTo, bcc: sender.bcc }),
      `${existing.id}:${attempt}`,
      existing.id,
    );
  } else {
    const ownerName = await loadOwnerName(admin, job.business_id);
    const messageId = randomUUID();
    const { email, snapshot } = await composeReplyEmail({
      business,
      ownerName,
      inquiry: {
        customerName: inquiry.customer_name,
        customerEmail: inquiry.customer_email,
        subject: inquiry.subject,
        message: inquiry.message,
        createdAt: inquiry.created_at,
        replyToken: inquiry.reply_token,
      },
      thread: messages,
      content: body!,
      messageId,
      aiNote: true,
    });
    // Saved before the provider is called, so a crash mid-send leaves a row that is resent.
    const { error: insertError } = await admin.from("messages").insert({
      id: messageId,
      business_id: job.business_id,
      inquiry_id: job.inquiry_id,
      customer_id: inquiry.customer_id,
      direction: "outbound",
      status: "sending",
      ...snapshot,
      attempt_count: 1,
      last_attempt_at: new Date().toISOString(),
      sent_by: null,
      ai_job_id: job.id,
    });
    if (insertError) throw new Error(`could not save the message (${insertError.code})`);
    delivery = await deliverReply(email, `${messageId}:1`, messageId);
    await recordDelivery(messageId, delivery);
    if (delivery.ok) return "sent"; // The trigger marks the job sent and schedules the next follow-up.
    return `send_failed:${await releaseAfterFailure(admin, job, ["sending"], delivery.error)}`;
  }

  const messageId = (stuck ?? existing)!.id;
  await recordDelivery(messageId, delivery);
  if (delivery.ok) return stuck ? "resent_after_stop" : "resent";
  return `send_failed:${await releaseAfterFailure(admin, job, ["sending"], delivery.error)}`;
}

type StoredMessage = {
  to_email: string;
  subject: string;
  body_html: string | null;
  body_text: string;
  rfc_message_id: string | null;
  in_reply_to: string | null;
  references_header: string | null;
  from_name: string | null;
  from_email: string | null;
  reply_to_email: string | null;
  bcc_email: string | null;
};

/**
 * A stored message as an email, exactly as written: the text, subject, recipient, Message-ID and
 * threading headers. The sender is the stored one (a resend with the same idempotency key must
 * send the same payload) or, for a new attempt after a failure, the current one.
 */
function storedEmail(
  message: StoredMessage,
  sender: { from: string; replyTo: string; bcc: string | null } | null,
): OutgoingReply {
  const stored = message.from_email && message.reply_to_email
    ? { from: formatAddress(message.from_name ?? "", message.from_email), replyTo: message.reply_to_email }
    : null;
  if (!message.rfc_message_id || !(sender ?? stored)) throw new Error("stored message is incomplete");
  return {
    from: (sender ?? stored)!.from,
    to: message.to_email,
    replyTo: (sender ?? stored)!.replyTo,
    bcc: sender ? sender.bcc : message.bcc_email,
    subject: message.subject,
    html: message.body_html,
    text: message.body_text,
    rfcMessageId: message.rfc_message_id,
    thread: message.in_reply_to
      ? { inReplyTo: message.in_reply_to, references: message.references_header ?? message.in_reply_to }
      : null,
  };
}

/** The owner's full name, for the default signature (Tech.md §8.2). */
async function loadOwnerName(admin: Admin, businessId: string): Promise<string> {
  const { data: membership, error } = await admin
    .from("memberships")
    .select("user_id")
    .eq("business_id", businessId)
    .eq("role", "owner")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`owner lookup failed (${error.code})`);
  if (!membership) return "";
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("full_name")
    .eq("id", membership.user_id)
    .maybeSingle();
  if (profileError) throw new Error(`profile lookup failed (${profileError.code})`);
  return profile?.full_name ?? "";
}

type Finish =
  | { status: "sent" }
  | { status: "cancelled"; cancel_reason: string }
  | { status: "skipped"; skip_code: "ai_decision" | "daily_limit" | "ai_refused"; skip_reason?: string };

/** Sets a final status on a job that is still in one of `from`. False when it changed meanwhile. */
async function finishJob(
  admin: Admin,
  job: Job,
  finish: Finish,
  from: JobStatus[] = ["running"],
): Promise<boolean> {
  const { data, error } = await admin
    .from("ai_jobs")
    .update({ ...finish, finished_at: new Date().toISOString(), locked_until: null })
    .eq("id", job.id)
    .in("status", from)
    .select("id");
  if (error) throw new Error(`could not finish the job (${error.code})`);
  return !!data?.length;
}

/**
 * A message stuck in "sending" whose attempts are used up (Tech.md §18.4): the message and its job
 * fail with "couldn't confirm this message was sent", so nothing shows "Sending…" for ever. The
 * email may still have gone out; if that send is recorded later, the trigger records the message
 * and its job as sent after all (DB.md §7.4).
 */
async function giveUpUnconfirmed(admin: Admin, job: Job, messageId: string): Promise<string> {
  const stored = formatProviderError({
    name: "delivery_unconfirmed",
    message: `no delivery result after ${MAX_AI_ATTEMPTS} attempts`,
  });
  const { error: messageError } = await admin
    .from("messages")
    .update({ status: "failed", error_message: stored })
    .eq("id", messageId)
    .eq("status", "sending");
  if (messageError) throw new Error(`could not fail the message (${messageError.code})`);
  const { data, error: jobError } = await admin
    .from("ai_jobs")
    .update({ status: "failed", finished_at: new Date().toISOString(), locked_until: null, error_message: stored })
    .eq("id", job.id)
    .in("status", ["running", "sending"])
    .select("id");
  if (jobError) throw new Error(`could not fail the job (${jobError.code})`);
  return data?.length ? "gave_up_unconfirmed" : "gone";
}

/**
 * After a failed attempt (Tech.md §18.4 step 7): stores the error and schedules the next attempt
 * 1, 4 or 10 minutes later, or fails the job after the 4th. A failed job schedules no follow-ups.
 */
async function releaseAfterFailure(
  admin: Admin,
  job: Job,
  from: JobStatus[],
  error: string,
): Promise<"retry_scheduled" | "failed" | "gone"> {
  const delay = retryDelayMinutes(job.attempt_count);
  const now = Date.now();
  const { data, error: updateError } = await admin
    .from("ai_jobs")
    .update(
      delay === null
        ? { status: "failed", finished_at: new Date(now).toISOString(), locked_until: null, error_message: error }
        : {
            status: "scheduled",
            due_at: new Date(now + delay * 60_000).toISOString(),
            locked_until: null,
            error_message: error,
          },
    )
    .eq("id", job.id)
    .in("status", from)
    .select("id");
  if (updateError) throw new Error(`could not release the job (${updateError.code})`);
  if (!data?.length) return "gone";
  return delay === null ? "failed" : "retry_scheduled";
}
