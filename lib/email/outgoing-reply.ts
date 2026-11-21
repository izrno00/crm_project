import "server-only";
import { renderReplyEmail } from "@/emails/reply-email";
import type { Database } from "@/lib/database.types";
import {
  businessLogoUrl,
  quoteSource,
  replySubject,
  signatureFor,
  threadHeaders,
  type ThreadHeaders,
} from "@/lib/email/reply-content";
import { formatProviderError, formatThrownError } from "@/lib/email/send-errors";
import {
  resolveSender,
  rfcMessageId,
  senderEnvFromProcess,
  type SenderBusiness,
  type SenderEnv,
} from "@/lib/email/sender";
import { formatDateTime } from "@/lib/format";
import { createAdminClient } from "@/utils/supabase/admin";
import { sendEmail } from "@/utils/resend/client";

// Building, sending and recording an email to the customer (Tech.md §9.2, §18.4 step 6). Shared by
// the owner's replies (`sendReply`, `retryMessage` in lib/actions/replies.ts) and the AI runner, so
// an AI message goes out exactly like a manual reply (PRD AI-21): the same sender, Reply-To, BCC,
// subject, quote, threading and template. Deliberately NOT a "use server" file: every export of
// such a file becomes a server action that the browser can call.

type BusinessRow = Database["public"]["Tables"]["businesses"]["Row"];
type MessageRow = Database["public"]["Tables"]["messages"]["Row"];
type MessageInsert = Database["public"]["Tables"]["messages"]["Insert"];

/** One email as it goes to the provider. */
export type OutgoingReply = {
  from: string;
  to: string;
  replyTo: string;
  bcc: string | null;
  subject: string;
  html: string | null;
  text: string;
  rfcMessageId: string;
  /** `In-Reply-To` / `References` for a follow-up; null on the first reply (Tech.md §9.2). */
  thread: ThreadHeaders | null;
};

/** The outcome of one attempt at the provider. */
export type Delivery = { ok: true; providerId: string } | { ok: false; error: string };

/** The business fields a reply needs: sender identity, signature, logo and timezone. */
export type ReplyBusiness = SenderBusiness &
  Pick<BusinessRow, "name" | "signature" | "logo_path" | "timezone">;

/** An earlier message of the inquiry, as read from `messages`, oldest first. */
export type ThreadMessage = Pick<
  MessageRow,
  "direction" | "status" | "rfc_message_id" | "content" | "from_name" | "received_at" | "created_at"
>;

export type ComposeReplyInput = {
  business: ReplyBusiness;
  /** The owner's full name, for the default signature. */
  ownerName: string;
  inquiry: {
    customerName: string;
    customerEmail: string;
    subject: string;
    message: string;
    createdAt: string;
    /** Server-only: it goes into the Reply-To header and nowhere else (Tech.md §8.1). */
    replyToken: string | null;
  };
  /** The inquiry's messages so far, oldest first. */
  thread: readonly ThreadMessage[];
  /** The text of the reply. */
  content: string;
  /** The new `messages.id`; it is also the base of the `Message-ID` header. */
  messageId: string;
  /** The "prepared with the help of AI" line under the signature (PRD AI-21). */
  aiNote: boolean;
  /** Defaults to the process environment. */
  env?: SenderEnv;
  /** For the logo URL. Defaults to `NEXT_PUBLIC_SUPABASE_URL`. */
  supabaseUrl?: string;
};

/** The values of the `messages` row that snapshot what was sent. */
export type ReplySnapshot = Required<
  Pick<
    MessageInsert,
    | "from_name"
    | "from_email"
    | "to_email"
    | "reply_to_email"
    | "bcc_email"
    | "subject"
    | "content"
    | "body_text"
    | "body_html"
    | "rfc_message_id"
    | "in_reply_to"
    | "references_header"
  >
>;

/**
 * Builds the email for a reply or follow-up, entirely from database values (PRD REP-2 to REP-7).
 * It quotes the customer's latest message and threads with the earlier sent replies and customer
 * replies. No I/O apart from rendering the template.
 */
export async function composeReplyEmail(
  input: ComposeReplyInput,
): Promise<{ email: OutgoingReply; snapshot: ReplySnapshot }> {
  const { business, inquiry, content, messageId } = input;

  // The thread's sent replies and customer replies: their Message-IDs thread this email, and the
  // customer's latest reply is what it quotes.
  const earlier = input.thread.filter((m) => m.direction === "inbound" || m.status === "sent");
  const quote = quoteSource(
    { customerName: inquiry.customerName, createdAt: inquiry.createdAt, message: inquiry.message },
    earlier
      .filter((m) => m.direction === "inbound")
      .map((m) => ({
        fromName: m.from_name,
        receivedAt: m.received_at,
        createdAt: m.created_at,
        content: m.content,
      })),
  );

  // Reply-To is the inquiry's reply address, so the customer's answer comes back here (PRD REP-4).
  const sender = resolveSender(business, input.env ?? senderEnvFromProcess(), inquiry.replyToken);
  const subject = replySubject(inquiry.subject);
  const { html, text } = await renderReplyEmail({
    businessName: business.name,
    logoUrl: businessLogoUrl(business.logo_path, input.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL),
    parts: {
      content,
      signature: signatureFor(business, input.ownerName),
      customerName: quote.name,
      receivedAt: formatDateTime(quote.at, business.timezone),
      original: quote.text,
      aiNote: input.aiNote,
    },
  });

  // Always the inquiry's customer email, never a Cc (PRD REP-2).
  const email: OutgoingReply = {
    from: sender.from,
    to: inquiry.customerEmail,
    replyTo: sender.replyTo,
    bcc: sender.bcc,
    subject,
    html,
    text,
    rfcMessageId: rfcMessageId(messageId, sender.messageIdDomain),
    thread: threadHeaders(earlier.map((m) => m.rfc_message_id)),
  };

  return {
    email,
    snapshot: {
      from_name: sender.fromName,
      from_email: sender.fromEmail,
      to_email: email.to,
      reply_to_email: sender.replyTo,
      bcc_email: sender.bcc,
      subject,
      content,
      body_text: text,
      body_html: html,
      rfc_message_id: email.rfcMessageId,
      in_reply_to: email.thread?.inReplyTo ?? null,
      references_header: email.thread?.references ?? null,
    },
  };
}

/** One attempt at the provider. Never throws: an exception counts as a failed attempt. */
export async function deliverReply(
  email: OutgoingReply,
  idempotencyKey: string,
  messageId: string,
): Promise<Delivery> {
  try {
    const { data, error } = await sendEmail(
      {
        from: email.from,
        to: email.to,
        replyTo: email.replyTo,
        bcc: email.bcc ?? undefined,
        subject: email.subject,
        text: email.text,
        ...(email.html ? { html: email.html } : {}),
        headers: {
          "Message-ID": email.rfcMessageId,
          ...(email.thread
            ? { "In-Reply-To": email.thread.inReplyTo, References: email.thread.references }
            : {}),
        },
      },
      { idempotencyKey },
    );
    if (error) {
      // Ids only: the provider's message can contain the customer's address (Tech.md §14).
      console.error("[reply] email provider rejected the reply", {
        messageId,
        name: error.name,
        statusCode: error.statusCode,
      });
      return { ok: false, error: formatProviderError(error) };
    }
    if (!data?.id) return { ok: false, error: formatThrownError("The provider returned no email id.") };
    return { ok: true, providerId: data.id };
  } catch (error) {
    console.error("[reply] sending the reply failed", { messageId });
    return { ok: false, error: formatThrownError(error) };
  }
}

/**
 * Stores the attempt's outcome. On success the on_message_status trigger then updates the inquiry
 * (answered, last activity, message count), logs the reply_sent / reply_failed event and, for an
 * AI message, marks its job sent and schedules the next follow-up (DB.md §7.4).
 */
export async function recordDelivery(messageId: string, delivery: Delivery) {
  const admin = createAdminClient();
  const { error } = await admin
    .from("messages")
    .update(
      delivery.ok
        ? {
            status: "sent" as const,
            sent_at: new Date().toISOString(),
            provider_message_id: delivery.providerId,
            error_message: null,
          }
        : { status: "failed" as const, error_message: delivery.error },
    )
    .eq("id", messageId);
  // The row then stays "sending": a manual reply shows as Unknown after two minutes, with Retry; an
  // AI message is recovered by the runner when its lease expires (Tech.md §18.4).
  if (error) console.error("[reply] could not store the send result", { messageId, code: error.code });
}
