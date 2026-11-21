import { en } from "@/lib/strings/en";

// The parts of a customer reply email (PRD REP-5, REP-6; Tech.md §8.2). Pure, so the send action,
// the composer preview and the unit tests share one definition of what the customer receives.

/** The longest reply an owner can write (PRD REP-1, DB.md §5.8). */
export const MAX_REPLY_LENGTH = 10_000;

/** The longest signature a business can save (DB.md §5.1). */
export const MAX_SIGNATURE_LENGTH = 1_000;

/** Line breaks from a textarea or the database, normalised to "\n". */
export const normalizeNewlines = (text: string) => text.replace(/\r\n?/g, "\n");

/** `Re: {subject}` on one line, without a second "Re:" when the subject already has one. */
export function replySubject(subject: string): string {
  const clean = subject.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  return /^re:/i.test(clean) ? clean : `Re: ${clean}`;
}

/** Used when the business has not written its own signature: owner name, then business name. */
export function defaultSignature(ownerName: string, businessName: string): string {
  return [ownerName.trim(), businessName.trim()].filter(Boolean).join("\n");
}

/** The signature added below every reply. */
export function signatureFor(
  business: { signature: string | null; name: string },
  ownerName: string,
): string {
  const own = business.signature ? normalizeNewlines(business.signature).trim() : "";
  return own || defaultSignature(ownerName, business.name);
}

export type ReplyParts = {
  /** What the owner wrote. */
  content: string;
  signature: string;
  customerName: string;
  /** When the inquiry was received, already formatted in the business timezone. */
  receivedAt: string;
  /** The customer's original message. */
  original: string;
  /**
   * AI messages only: the "prepared with the help of AI" line under the signature (PRD AI-21).
   * Manual replies never set it.
   */
  aiNote?: boolean;
};

export const quoteHeader = (parts: Pick<ReplyParts, "receivedAt" | "customerName">) =>
  en.emails.reply.quoteHeader(parts.receivedAt, parts.customerName);

/** Every line prefixed with "> " (a bare ">" for empty lines), as mail clients quote. */
export function quoteLines(text: string): string {
  return normalizeNewlines(text)
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}

/**
 * The plain-text email exactly as sent: the reply, the signature (with the AI note on its own line
 * directly under it, for AI messages), then the quoted original. It is also stored in
 * `messages.body_text`.
 */
export function buildReplyText(parts: ReplyParts): string {
  const signature = [parts.signature.trim(), parts.aiNote ? en.emails.reply.aiNote : ""]
    .filter(Boolean)
    .join("\n");
  const sections = [
    normalizeNewlines(parts.content).trim(),
    signature,
    `${quoteHeader(parts)}\n${quoteLines(parts.original.trim())}`,
  ].filter(Boolean);
  return sections.join("\n\n");
}

/** What a reply quotes below the signature: who wrote it, when (ISO time) and the text. */
export type QuoteSource = { name: string; at: string; text: string };

export type CustomerReplyForQuote = {
  fromName: string | null;
  receivedAt: string | null;
  createdAt: string;
  content: string;
};

/**
 * The message a reply quotes (PRD REP-6): the customer's latest reply that has text, or the
 * original inquiry when they have not replied yet (or only sent attachments). A reply's author is
 * the name in its From header, else the customer's name.
 */
export function quoteSource(
  inquiry: { customerName: string; createdAt: string; message: string },
  customerReplies: readonly CustomerReplyForQuote[],
): QuoteSource {
  const at = (reply: CustomerReplyForQuote) => new Date(reply.receivedAt ?? reply.createdAt).getTime();
  const latest = customerReplies
    .filter((reply) => reply.content.trim())
    .reduce<CustomerReplyForQuote | null>((best, reply) => (!best || at(reply) >= at(best) ? reply : best), null);

  if (!latest) return { name: inquiry.customerName, at: inquiry.createdAt, text: inquiry.message };
  return {
    name: latest.fromName?.trim() || inquiry.customerName,
    at: latest.receivedAt ?? latest.createdAt,
    text: latest.content,
  };
}

/** How many of the latest Message-IDs `References` keeps after the conversation's first one. */
export const MAX_REFERENCES = 10;

/** A single `<…>` Message-ID with nothing that could break a header (no spaces or line breaks). */
const MESSAGE_ID = /^<[^<>\s]+>$/;

export type ThreadHeaders = { inReplyTo: string; references: string };

/**
 * Threading headers for a follow-up, so it lands in the same thread in the customer's mail client
 * (PRD REP-6a, Tech.md §9.2). `ids` are the Message-IDs of the conversation's earlier sent replies
 * and customer replies, oldest first. `In-Reply-To` is the latest one; `References` is the first
 * one plus the latest 10, so a long thread keeps its root without the header growing forever.
 * Returns null when there is nothing to refer to (the first reply). Malformed ids are skipped.
 */
export function threadHeaders(ids: readonly string[]): ThreadHeaders | null {
  const clean = [...new Set(ids.map((id) => id.trim()).filter((id) => MESSAGE_ID.test(id)))];
  if (clean.length === 0) return null;

  const latest = clean.slice(-MAX_REFERENCES);
  const references = latest[0] === clean[0] ? latest : [clean[0], ...latest];
  return { inReplyTo: clean[clean.length - 1], references: references.join(" ") };
}

/** The public URL of a business logo, for the email header (the bucket is public, DB.md §10). */
export function businessLogoUrl(logoPath: string | null, supabaseUrl: string | undefined) {
  if (!logoPath || !supabaseUrl) return null;
  const path = logoPath.split("/").map(encodeURIComponent).join("/");
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/business-logos/${path}`;
}
