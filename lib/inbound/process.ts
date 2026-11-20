import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { notifyCustomerReply, notifyMisdirectedReply } from "@/lib/email/notify";
import { parseReplyToken } from "@/lib/email/sender";
import {
  attachmentNames,
  capText,
  headerValue,
  isAutomatedEmail,
  MAX_INBOUND_BODY,
  normalizeMessageId,
  oneLine,
  parseMailbox,
  replyBodies,
  threadIdsFromHeaders,
  toPlainText,
} from "@/lib/inbound/parse";
import type { Json } from "@/lib/database.types";
import { createAdminClient } from "@/utils/supabase/admin";
import { getResendFullAccess } from "@/utils/resend/client";

// The inbound pipeline: customer replies imported into their inquiry (Tech.md §10.3, PRD IN-1 to
// IN-11). Called by the Resend webhook route after its signature check. Service role only: there
// is no user session. Logs carry ids and outcomes only, never addresses, subjects or text.

/** Unmatched and ignored emails are kept this long, then pruned (PRD PRIV-6). */
const RETENTION_DAYS = 30;

/** Text and headers that a dev simulation carries in place of Resend's received-email API. */
export type SimulatedContent = {
  text?: string | null;
  html?: string | null;
  headers?: Record<string, string> | null;
  attachments?: { filename?: string | null }[];
};

/** The `data` of Resend's `email.received` webhook event: metadata only. */
export type ReceivedEmailData = {
  email_id: string;
  created_at?: string;
  from?: string;
  to?: string[];
  cc?: string[];
  received_for?: string[];
  message_id?: string;
  subject?: string;
  attachments?: { filename?: string | null }[];
  /** Dev simulation only (scripts/simulate-inbound.ts); never trusted in production. */
  simulated?: SimulatedContent;
};

export type ReceivedEmailEvent = { type: "email.received"; created_at?: string; data: ReceivedEmailData };

type Outcome = "imported" | "unmatched" | "ignored";
export type InboundResult = { outcome: Outcome | "duplicate"; inboundEmailId: string; messageId?: string };

/** The email as fetched from Resend (or simulated). */
type FetchedEmail = {
  from: string;
  to: string[];
  cc: string[];
  receivedFor: string[];
  subject: string;
  text: string | null;
  html: string | null;
  headers: Record<string, string>;
  messageId: string | null;
  createdAt: string;
  attachments: { filename?: string | null }[];
};

type Admin = ReturnType<typeof createAdminClient>;

type MatchedInquiry = {
  id: string;
  business_id: string;
  customer_id: string;
  customer_email: string;
  /** The reply address the email was sent to, when matched by token. */
  replyAddress: string | null;
};

const FINAL_OUTCOMES = new Set(["imported", "unmatched", "ignored"]);

const isSimulation = (data: ReceivedEmailData) =>
  process.env.NODE_ENV === "development" && data.email_id.startsWith("sim_") && !!data.simulated;

/** The webhook's metadata, without the simulated content (which holds the email's text). */
function metadataOf(data: ReceivedEmailData): Json {
  const { simulated: _simulated, ...metadata } = data;
  void _simulated;
  return metadata as unknown as Json;
}

async function fetchEmail(data: ReceivedEmailData): Promise<FetchedEmail> {
  const fromMetadata = {
    from: data.from ?? "",
    to: data.to ?? [],
    cc: data.cc ?? [],
    receivedFor: data.received_for ?? [],
    subject: data.subject ?? "",
    messageId: data.message_id ?? null,
    createdAt: data.created_at ?? new Date().toISOString(),
  };

  if (isSimulation(data)) {
    const sim = data.simulated!;
    return {
      ...fromMetadata,
      text: sim.text ?? null,
      html: sim.html ?? null,
      headers: sim.headers ?? {},
      attachments: sim.attachments ?? data.attachments ?? [],
    };
  }

  const { data: email, error } = await getResendFullAccess().emails.receiving.get(data.email_id);
  if (error || !email) throw new FetchError(error?.name ?? "no_data");
  return {
    from: email.from || fromMetadata.from,
    to: email.to ?? fromMetadata.to,
    cc: email.cc ?? fromMetadata.cc,
    receivedFor: email.received_for ?? fromMetadata.receivedFor,
    subject: email.subject ?? fromMetadata.subject,
    text: email.text,
    html: email.html,
    headers: email.headers ?? {},
    messageId: email.message_id || fromMetadata.messageId,
    createdAt: email.created_at || fromMetadata.createdAt,
    attachments: email.attachments ?? [],
  };
}

class FetchError extends Error {}

/** What is kept for unmatched and ignored emails, so they can be looked into (30 days). */
const keptContent = (email: FetchedEmail): Json => ({
  text: capText(toPlainText(email), MAX_INBOUND_BODY).text,
  headers: email.headers,
});

const INQUIRY_COLUMNS = "id, business_id, customer_id, customer_email";

// 1. The reply address (reply+{token}@{INBOUND_EMAIL_DOMAIN}); 2. the Message-IDs it replies to.
async function matchInquiry(admin: Admin, email: FetchedEmail): Promise<MatchedInquiry | null> {
  const domain = process.env.INBOUND_EMAIL_DOMAIN;
  for (const address of [...email.receivedFor, ...email.to, ...email.cc]) {
    const token = parseReplyToken(address, domain);
    if (!token) continue;
    const { data, error } = await admin
      .from("inquiries")
      .select(INQUIRY_COLUMNS)
      .eq("reply_token", token)
      .maybeSingle();
    if (error) throw new Error(`inquiry lookup failed (${error.code})`);
    if (data) return { ...data, replyAddress: parseMailbox(address)?.email ?? null };
  }

  const threadIds = threadIdsFromHeaders(email.headers);
  if (threadIds.length === 0) return null;
  const { data: replies, error } = await admin
    .from("messages")
    .select("inquiry_id")
    .eq("direction", "outbound")
    .in("rfc_message_id", threadIds)
    .limit(1);
  if (error) throw new Error(`thread lookup failed (${error.code})`);
  const inquiryId = replies?.[0]?.inquiry_id;
  if (!inquiryId) return null;

  const { data, error: inquiryError } = await admin
    .from("inquiries")
    .select(INQUIRY_COLUMNS)
    .eq("id", inquiryId)
    .maybeSingle();
  if (inquiryError) throw new Error(`inquiry lookup failed (${inquiryError.code})`);
  return data ? { ...data, replyAddress: null } : null;
}

type SenderCheck = "customer" | "business" | "other";

// Customer wins (agreed 2026-11-20): the inquiry's customer is imported even when their address is
// also the business's own (in development the owner's Gmail is both).
async function classifySender(admin: Admin, inquiry: MatchedInquiry, sender: string): Promise<SenderCheck> {
  const [{ data: customer }, { data: business }] = await Promise.all([
    admin.from("customers").select("email").eq("id", inquiry.customer_id).maybeSingle(),
    admin.from("businesses").select("email, reply_to_email").eq("id", inquiry.business_id).maybeSingle(),
  ]);
  const same = (address: string | null | undefined) => !!address && address.toLowerCase() === sender;
  if (same(inquiry.customer_email) || same(customer?.email)) return "customer";
  if (same(business?.email) || same(business?.reply_to_email)) return "business";
  return "other";
}

async function finish(
  admin: Admin,
  rowId: string,
  fields: {
    outcome: Outcome | "failed";
    reason?: string | null;
    business_id?: string | null;
    inquiry_id?: string | null;
    message_id?: string | null;
    content?: Json | null;
  },
) {
  const { error } = await admin
    .from("inbound_emails")
    .update({ ...fields, processed_at: new Date().toISOString() })
    .eq("id", rowId);
  if (error) throw new Error(`could not record the outcome (${error.code})`);
}

// Insert the customer reply. The on_inbound_message trigger then updates the inquiry: count,
// activity and status clock, reopen, unread, auto-restore and the customer_replied event.
async function insertReply(
  admin: Admin,
  inquiry: MatchedInquiry,
  email: FetchedEmail,
  providerEmailId: string,
): Promise<{ messageId: string; alreadyImported: boolean }> {
  const sender = parseMailbox(email.from);
  const { content, bodyText, isTruncated } = replyBodies(email);
  const ownId = normalizeMessageId(email.messageId);
  const inReplyTo = oneLine(headerValue(email.headers, "in-reply-to"), 998) || null;
  const references = oneLine(headerValue(email.headers, "references"), 4000) || null;

  const row = {
    business_id: inquiry.business_id,
    inquiry_id: inquiry.id,
    customer_id: inquiry.customer_id,
    direction: "inbound" as const,
    status: "received" as const,
    from_name: sender?.name ?? null,
    from_email: sender?.email ?? "unknown@flowdesk.invalid",
    to_email: inquiry.replyAddress ?? parseMailbox(email.to[0])?.email ?? "unknown@flowdesk.invalid",
    subject: oneLine(email.subject),
    content,
    body_text: bodyText,
    body_html: null,
    is_truncated: isTruncated,
    attachment_names: attachmentNames(email.attachments),
    provider: "resend",
    provider_message_id: providerEmailId,
    in_reply_to: inReplyTo,
    references_header: references,
    received_at: email.createdAt,
  };
  const generatedId = () => `<inbound-${randomUUID()}@flowdesk.invalid>`;

  const insert = (rfcMessageId: string) =>
    admin.from("messages").insert({ ...row, rfc_message_id: rfcMessageId }).select("id").single();

  let result = await insert(ownId ?? generatedId());
  if (result.error?.code === "23505" && ownId) {
    // The same email was already imported (for example delivered under two ids): link it.
    const { data: existing } = await admin
      .from("messages")
      .select("id, direction")
      .eq("rfc_message_id", ownId)
      .maybeSingle();
    if (existing?.direction === "inbound") return { messageId: existing.id, alreadyImported: true };
    // The id belongs to one of our own replies (a bounce-back): store this one under a new id.
    result = await insert(generatedId());
  }
  if (result.error || !result.data) throw new Error(`could not store the reply (${result.error?.code ?? "no_id"})`);
  return { messageId: result.data.id, alreadyImported: false };
}

// Deletes unmatched and ignored emails older than 30 days (PRD PRIV-6). The feature's only DELETE.
async function prune() {
  try {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { error } = await createAdminClient()
      .from("inbound_emails")
      .delete()
      .in("outcome", ["unmatched", "ignored"])
      .lt("created_at", cutoff);
    if (error) console.error("[inbound] pruning failed", { code: error.code });
  } catch {
    console.error("[inbound] pruning failed");
  }
}

/**
 * Processes one `email.received` event (Tech.md §10.3). Idempotent: Resend retries and duplicate
 * deliveries are recognised by the email id. Throws on errors worth retrying (the route then
 * answers 500 and Resend tries again).
 */
export async function handleReceivedEmail(event: ReceivedEmailEvent): Promise<InboundResult> {
  const admin = createAdminClient();
  const data = event.data;
  const emailId = data.email_id;
  const sender = parseMailbox(data.from);

  // 1. Deduplicate.
  const { data: inserted, error: insertError } = await admin
    .from("inbound_emails")
    .insert({
      provider_email_id: emailId,
      payload: metadataOf(data),
      from_email: sender?.email ?? null,
      subject: data.subject ? oneLine(data.subject) : null,
      received_at: data.created_at ?? null,
    })
    .select("id")
    .single();

  let rowId: string;
  if (insertError) {
    if (insertError.code !== "23505") throw new Error(`could not record the email (${insertError.code})`);
    const { data: existing, error } = await admin
      .from("inbound_emails")
      .select("id, outcome, message_id")
      .eq("provider_email_id", emailId)
      .single();
    if (error || !existing) throw new Error(`could not read the recorded email (${error?.code ?? "none"})`);
    if (FINAL_OUTCOMES.has(existing.outcome)) {
      console.info("[inbound] duplicate delivery", { emailId, outcome: existing.outcome });
      return { outcome: "duplicate", inboundEmailId: existing.id, messageId: existing.message_id ?? undefined };
    }
    rowId = existing.id; // pending or failed: a retry.
  } else {
    rowId = inserted.id;
  }

  after(prune);

  try {
    // 2. Fetch the text and headers.
    let email: FetchedEmail;
    try {
      email = await fetchEmail(data);
    } catch (error) {
      await finish(admin, rowId, { outcome: "failed", reason: "fetch_failed" });
      throw error instanceof FetchError ? new Error(`fetch failed (${error.message})`) : error;
    }

    // 3. Match.
    const inquiry = await matchInquiry(admin, email);
    if (!inquiry) {
      await finish(admin, rowId, { outcome: "unmatched", reason: "no_match", content: keptContent(email) });
      console.info("[inbound] unmatched", { emailId });
      return { outcome: "unmatched", inboundEmailId: rowId };
    }
    const matched = { business_id: inquiry.business_id, inquiry_id: inquiry.id };

    // 4. Filter: auto-replies, then the customer, then the business's own address.
    if (isAutomatedEmail(email.headers, email.from)) {
      await finish(admin, rowId, { ...matched, outcome: "ignored", reason: "auto_reply", content: keptContent(email) });
      console.info("[inbound] ignored", { emailId, inquiryId: inquiry.id, reason: "auto_reply" });
      return { outcome: "ignored", inboundEmailId: rowId };
    }
    const from = parseMailbox(email.from)?.email ?? "";
    if ((await classifySender(admin, inquiry, from)) === "business") {
      await finish(admin, rowId, {
        ...matched,
        outcome: "ignored",
        reason: "from_business",
        content: keptContent(email),
      });
      after(() => notifyMisdirectedReply(rowId));
      console.info("[inbound] ignored", { emailId, inquiryId: inquiry.id, reason: "from_business" });
      return { outcome: "ignored", inboundEmailId: rowId };
    }

    // 5-6. Import and record.
    const { messageId, alreadyImported } = await insertReply(admin, inquiry, email, emailId);
    await finish(admin, rowId, {
      ...matched,
      outcome: "imported",
      reason: alreadyImported ? "already_imported" : null,
      message_id: messageId,
      content: null,
    });
    console.info("[inbound] imported", { emailId, inquiryId: inquiry.id, messageId, alreadyImported });

    // 7. Tell the owner (skipped for suspended businesses and when the toggle is off).
    if (!alreadyImported) after(() => notifyCustomerReply(messageId));
    return { outcome: "imported", inboundEmailId: rowId, messageId };
  } catch (error) {
    // Anything unexpected: keep the row retryable and let Resend try again.
    await admin
      .from("inbound_emails")
      .update({ outcome: "failed", reason: "error" })
      .eq("id", rowId)
      .neq("outcome", "failed");
    throw error;
  }
}
