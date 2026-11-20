import "server-only";
import { renderCustomerReplyEmail } from "@/emails/customer-reply-email";
import { renderMisdirectedReplyEmail } from "@/emails/misdirected-reply-email";
import { renderNewInquiryEmail } from "@/emails/new-inquiry-email";
import { formatDateTime } from "@/lib/format";
import { en } from "@/lib/strings/en";
import { createAdminClient } from "@/utils/supabase/admin";
import { sendEmail } from "@/utils/resend/client";

const PREVIEW_LENGTH = 300;

// Sender for platform emails: "Flowdesk <notifications@{domain}>". Without a verified sending
// domain (development), sendEmail() falls back to RESEND_FROM_EMAIL.
function platformFrom(brand: string): string | undefined {
  const domain = process.env.PLATFORM_SENDING_DOMAIN?.trim();
  return domain ? `${brand} <notifications@${domain}>` : undefined;
}

const shorten = (text: string) =>
  text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH).trimEnd()}…` : text;

const brandName = () => process.env.PLATFORM_NAME?.trim() || en.brand;
const inquiryUrl = (inquiryId: string) =>
  `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/inquiries/${inquiryId}`;
// Header text: no line breaks.
const headerText = (text: string) => text.replace(/[\r\n]+/g, " ").trim();

/**
 * Emails the business that a new inquiry arrived (PRD NOT-1 to NOT-3, Tech.md §9.3).
 * Runs inside `after()`, so it never delays the visitor's response. It never throws:
 * a failed notification must not lose or reject the inquiry. Failures are logged without
 * any visitor data (Tech.md §14).
 */
export async function notifyNewInquiry(inquiryId: string): Promise<void> {
  try {
    const admin = createAdminClient();

    const { data: inquiry } = await admin
      .from("inquiries")
      .select("id, business_id, source_id, customer_name, subject, message, created_at")
      .eq("id", inquiryId)
      .maybeSingle();
    if (!inquiry) {
      console.error("[notify] inquiry not found", { inquiryId });
      return;
    }

    const { data: business } = await admin
      .from("businesses")
      .select("name, email, timezone, notify_new_inquiry")
      .eq("id", inquiry.business_id)
      .maybeSingle();
    if (!business) {
      console.error("[notify] business not found", { inquiryId });
      return;
    }
    // Notifications are on by default and can be turned off in business settings (NOT-2).
    if (!business.notify_new_inquiry) return;

    let sourceName: string | null = null;
    if (inquiry.source_id) {
      const { data: source } = await admin
        .from("inquiry_sources")
        .select("name")
        .eq("id", inquiry.source_id)
        .maybeSingle();
      sourceName = source?.name ?? null;
    }

    const brand = brandName();

    const { html, text } = await renderNewInquiryEmail({
      brand,
      businessName: business.name,
      customerName: inquiry.customer_name,
      subject: inquiry.subject,
      messagePreview: shorten(inquiry.message),
      sourceName,
      receivedAt: formatDateTime(inquiry.created_at, business.timezone),
      openUrl: inquiryUrl(inquiry.id),
    });

    const { error } = await sendEmail(
      {
        from: platformFrom(brand),
        to: business.email,
        // Subjects are validated at intake to have no line breaks; strip them anyway for the header.
        subject: en.emails.newInquiry.subject(inquiry.subject.replace(/[\r\n]+/g, " ")),
        html,
        text,
      },
      { idempotencyKey: `notify:${inquiry.id}` },
    );
    if (error) {
      console.error("[notify] email provider rejected the notification", {
        inquiryId,
        name: error.name,
        message: error.message,
      });
    }
  } catch (error) {
    console.error("[notify] notification failed", {
      inquiryId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

/**
 * Emails the business that a customer replied (PRD NOT-4, Tech.md §9.3). Runs inside `after()` and
 * never throws. Skipped when the toggle is off or the business isn't active, and while the inquiry
 * still has an earlier customer reply the owner hasn't opened: they were already told about it.
 * Not a forward: the email has a short preview, and the conversation is read in Flowdesk.
 */
export async function notifyCustomerReply(messageId: string): Promise<void> {
  try {
    const admin = createAdminClient();

    const { data: message } = await admin
      .from("messages")
      .select("id, business_id, inquiry_id, direction, content, received_at, created_at")
      .eq("id", messageId)
      .maybeSingle();
    if (!message || message.direction !== "inbound") {
      console.error("[notify] customer reply not found", { messageId });
      return;
    }

    const [{ data: inquiry }, { data: business }] = await Promise.all([
      admin
        .from("inquiries")
        .select("id, customer_name, subject, read_at, seen_until")
        .eq("id", message.inquiry_id)
        .maybeSingle(),
      admin
        .from("businesses")
        .select("name, email, timezone, status, notify_customer_reply")
        .eq("id", message.business_id)
        .maybeSingle(),
    ]);
    if (!inquiry || !business) {
      console.error("[notify] inquiry or business not found", { messageId });
      return;
    }
    if (!business.notify_customer_reply || business.status !== "active") return;

    const receivedAt = message.received_at ?? message.created_at;

    // Throttle: an earlier reply that arrived after the owner last had the inquiry open, and is
    // still unread, already produced a notification.
    if (!inquiry.read_at) {
      let earlier = admin
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("inquiry_id", inquiry.id)
        .eq("direction", "inbound")
        .neq("id", message.id)
        .lt("received_at", receivedAt);
      if (inquiry.seen_until) earlier = earlier.gt("received_at", inquiry.seen_until);
      const { count, error } = await earlier;
      if (error) {
        console.error("[notify] throttle check failed", { messageId, code: error.code });
        return;
      }
      if ((count ?? 0) > 0) return;
    }

    const brand = brandName();
    const name = headerText(inquiry.customer_name);
    const { html, text } = await renderCustomerReplyEmail({
      brand,
      businessName: business.name,
      customerName: inquiry.customer_name,
      subject: inquiry.subject,
      replyPreview: shorten(message.content.trim()),
      receivedAt: formatDateTime(receivedAt, business.timezone),
      openUrl: inquiryUrl(inquiry.id),
    });

    // No Reply-To: answering this email must never loop back into the inquiry (Tech.md §8.1).
    const { error } = await sendEmail(
      {
        from: platformFrom(brand),
        to: business.email,
        subject: en.emails.customerReply.subject(name, headerText(inquiry.subject)),
        html,
        text,
      },
      { idempotencyKey: `notify-reply:${message.id}` },
    );
    if (error) {
      console.error("[notify] email provider rejected the reply notification", {
        messageId,
        name: error.name,
        message: error.message,
      });
    }
  } catch (error) {
    console.error("[notify] reply notification failed", {
      messageId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

/**
 * Tells the business that an email sent from its own address to a reply address did not reach the
 * customer (PRD NOT-5, Tech.md §9.3): typically the owner answering their BCC copy. No toggle;
 * skipped only when the business isn't active. Never repeats what the owner wrote, never throws.
 */
export async function notifyMisdirectedReply(inboundEmailId: string): Promise<void> {
  try {
    const admin = createAdminClient();

    const { data: inbound } = await admin
      .from("inbound_emails")
      .select("id, business_id, inquiry_id")
      .eq("id", inboundEmailId)
      .maybeSingle();
    if (!inbound?.business_id || !inbound.inquiry_id) {
      console.error("[notify] misdirected email not found", { inboundEmailId });
      return;
    }

    const [{ data: inquiry }, { data: business }] = await Promise.all([
      admin.from("inquiries").select("id, customer_name, subject").eq("id", inbound.inquiry_id).maybeSingle(),
      admin.from("businesses").select("name, email, status").eq("id", inbound.business_id).maybeSingle(),
    ]);
    if (!inquiry || !business) {
      console.error("[notify] inquiry or business not found", { inboundEmailId });
      return;
    }
    if (business.status !== "active") return;

    const brand = brandName();
    const { html, text } = await renderMisdirectedReplyEmail({
      brand,
      businessName: business.name,
      customerName: inquiry.customer_name,
      subject: inquiry.subject,
      openUrl: inquiryUrl(inquiry.id),
    });

    const { error } = await sendEmail(
      {
        from: platformFrom(brand),
        to: business.email,
        subject: en.emails.misdirectedReply.subject(
          headerText(inquiry.customer_name),
          headerText(inquiry.subject),
        ),
        html,
        text,
      },
      { idempotencyKey: `notify-misdirected:${inbound.id}` },
    );
    if (error) {
      console.error("[notify] email provider rejected the misdirected-reply email", {
        inboundEmailId,
        name: error.name,
        message: error.message,
      });
    }
  } catch (error) {
    console.error("[notify] misdirected-reply email failed", {
      inboundEmailId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}
