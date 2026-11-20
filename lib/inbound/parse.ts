import { convert } from "html-to-text";
import { en } from "@/lib/strings/en";

// Pure parsing for imported customer replies (Tech.md §10.4, PRD IN-1 to IN-11). No server-only
// import, so the pipeline and the unit tests share it. Customer HTML is only ever converted to
// plain text here; it is never stored or rendered.

/** The customer's new text is cut to this length (PRD IN-9, DB.md §5.8). */
export const MAX_INBOUND_CONTENT = 20_000;
/** The full email (shown by "Show full email") is cut to this length. */
export const MAX_INBOUND_BODY = 200_000;
/** How many attachment names are kept, and how long each may be. */
const MAX_ATTACHMENTS = 50;
const MAX_ATTACHMENT_NAME = 255;

export type EmailHeaders = Record<string, string> | null | undefined;

/** A header's value, matching the name case-insensitively. Empty string when absent. */
export function headerValue(headers: EmailHeaders, name: string): string {
  if (!headers) return "";
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return typeof value === "string" ? value : String(value ?? "");
  }
  return "";
}

const hasHeader = (headers: EmailHeaders, name: string) =>
  !!headers && Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase());

// Line breaks, NUL and other control characters (except tab) never belong in a one-line value.
// (Postgres text cannot hold NUL at all.)
const CONTROL = new RegExp(`[${String.fromCharCode(0)}-${String.fromCharCode(8)}${String.fromCharCode(11)}-${String.fromCharCode(31)}${String.fromCharCode(127)}]`, "g");
const NUL = new RegExp(String.fromCharCode(0), "g");

/** One line of header text: no line breaks or control characters, trimmed and capped. */
export const oneLine = (value: string, max = 998) =>
  value.replace(/[\r\n]+/g, " ").replace(CONTROL, "").replace(/\s+/g, " ").trim().slice(0, max);

export type Mailbox = { name: string | null; email: string };

/**
 * `Name <a@b.c>`, `"Doe, Jane" <a@b.c>` or a bare `a@b.c` → `{ name, email }` (email lower-cased).
 * Null when there is no address in it.
 */
export function parseMailbox(value: string | null | undefined): Mailbox | null {
  const text = oneLine(value ?? "", 2000);
  if (!text) return null;
  const angle = text.match(/^(.*)<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/);
  if (angle) {
    const name = angle[1]
      .trim()
      .replace(/^"(.*)"$/, "$1")
      .replace(/\\(.)/g, "$1")
      .trim();
    return { name: name ? name.slice(0, 200) : null, email: angle[2].toLowerCase() };
  }
  const bare = text.match(/^[^\s<>@]+@[^\s<>@]+$/);
  return bare ? { name: null, email: text.toLowerCase() } : null;
}

// A Message-ID that can be used safely in a query value and a header: no spaces, quotes, commas
// or parentheses. Real ids never contain them.
const SAFE_MESSAGE_ID = /^<[^<>\s"(),\\]+>$/;

/** A single `<…>` Message-ID, or null when the value isn't one. */
export function normalizeMessageId(value: string | null | undefined): string | null {
  const text = oneLine(value ?? "", 998);
  if (!text) return null;
  const id = text.startsWith("<") ? text : `<${text}>`;
  return SAFE_MESSAGE_ID.test(id) ? id : null;
}

/**
 * The Message-IDs an email replies to: `In-Reply-To` first, then `References` from newest to
 * oldest, without duplicates. Used to match a reply that lost its reply address (Tech.md §10.3).
 */
export function threadIdsFromHeaders(headers: EmailHeaders): string[] {
  const idsIn = (value: string) => value.match(/<[^<>\s]+>/g) ?? [];
  const ids = [
    ...idsIn(headerValue(headers, "in-reply-to")),
    ...idsIn(headerValue(headers, "references")).reverse(),
  ].filter((id) => SAFE_MESSAGE_ID.test(id));
  return [...new Set(ids)].slice(0, 20);
}

/**
 * Auto-replies, out-of-office messages and bounces (PRD IN-5). Header rules only, no subject
 * heuristics: `Auto-Submitted` other than `no`, `X-Autoreply` / `X-Autorespond`, a bulk-style
 * `Precedence`, a `multipart/report` (delivery report), or a mailer-daemon / postmaster sender.
 */
export function isAutomatedEmail(headers: EmailHeaders, from: string | null | undefined): boolean {
  const autoSubmitted = headerValue(headers, "auto-submitted").trim().toLowerCase();
  if (hasHeader(headers, "auto-submitted") && autoSubmitted !== "no") return true;
  if (hasHeader(headers, "x-autoreply") || hasHeader(headers, "x-autorespond")) return true;
  const precedence = headerValue(headers, "precedence").trim().toLowerCase();
  if (["bulk", "junk", "list", "auto_reply"].includes(precedence)) return true;
  if (headerValue(headers, "content-type").trim().toLowerCase().startsWith("multipart/report")) return true;
  const local = parseMailbox(from)?.email.split("@")[0] ?? "";
  return local === "mailer-daemon" || local === "postmaster";
}

/** Line breaks normalised to "\n", NUL removed, trailing spaces trimmed from each line. */
function cleanText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(NUL, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .trim();
}

/**
 * The email as plain text: its text part, or else its HTML converted to text. Images (often
 * inline `data:` URIs) are dropped; links keep their address in brackets.
 */
export function toPlainText({ text, html }: { text?: string | null; html?: string | null }): string {
  if (text && text.trim()) return cleanText(text);
  if (html && html.trim()) {
    return cleanText(
      convert(html, {
        wordwrap: false,
        selectors: [
          { selector: "img", format: "skip" },
          { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
        ],
      }),
    );
  }
  return "";
}

// "On Fri, 20 Nov 2026 at 14:05, Jane <jane@x.com> wrote:" (Gmail, Apple Mail, and our own
// en.emails.reply.quoteHeader). Gmail sometimes wraps it over two lines.
const ON_WROTE = /^\s*On\s.+\swrote:\s*$/i;
const ON_START = /^\s*On\s/i;
const WROTE_END = /\swrote:\s*$/i;
const ORIGINAL_MESSAGE = /^\s*-{2,}\s*Original Message\s*-{2,}\s*$/i;
const OUTLOOK_DIVIDER = /^\s*_{20,}\s*$/;
const OUTLOOK_FROM = /^\s*\*?From:\*?\s+\S/i;
const OUTLOOK_SENT = /^\s*\*?(Sent|Date):\*?\s+\S/i;
const QUOTED = /^\s*>/;
// A non-English attribution above a ">" block: ends with ":" and holds "<address>" (maybe wrapped).
const ATTRIBUTION_END = /:\s*$/;
const ATTRIBUTION_ADDRESS = /<\s*[^<>\s]+@[^<>\s]+\s*>/;

// Our own quote header, so a reply to a Flowdesk email is always recognised (en.emails.reply).
const OWN_QUOTE_HEADER = (() => {
  const sample = en.emails.reply.quoteHeader("DATE", "NAME");
  const pattern = sample
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace("DATE", ".+")
    .replace("NAME", ".+");
  return new RegExp(`^\\s*${pattern}\\s*$`, "i");
})();

/**
 * The customer's new text, without the quoted earlier conversation (PRD IN-6). Cuts at the first
 * of: an "On … wrote:" line (or a pair of lines), "-----Original Message-----", an Outlook
 * "From:" + "Sent:" header block or "_____" divider, or a trailing block of ">"-quoted lines.
 * Returns the full text when cutting would leave nothing (a quote-only email).
 */
export function stripQuotedReply(text: string): string {
  const full = cleanText(text);
  const lines = full.split("\n");
  let cut = lines.length;

  for (let i = 0; i < lines.length && i < cut; i++) {
    const line = lines[i];
    const next = lines[i + 1] ?? "";
    if (
      ON_WROTE.test(line) ||
      OWN_QUOTE_HEADER.test(line) ||
      (ON_START.test(line) && !WROTE_END.test(line) && WROTE_END.test(next)) ||
      ORIGINAL_MESSAGE.test(line) ||
      OUTLOOK_DIVIDER.test(line) ||
      (OUTLOOK_FROM.test(line) && lines.slice(i + 1, i + 5).some((l) => OUTLOOK_SENT.test(l)))
    ) {
      cut = i;
      break;
    }
  }

  // A trailing block of quoted lines (blank lines inside it are part of the block).
  let end = lines.length;
  while (end > 0 && !lines[end - 1].trim()) end--;
  if (end > 0 && QUOTED.test(lines[end - 1])) {
    let start = end;
    while (start > 0 && (QUOTED.test(lines[start - 1]) || !lines[start - 1].trim())) start--;
    // The attribution just above the block, in any language ("pet, 20. stu 2026. u 17:31 Acme
    // <a@b.c> napisao je:", "Am … schrieb Acme <a@b.c>:"): one line, or a wrapped pair, that ends
    // with ":" and names an address in angle brackets.
    if (start > 0 && ATTRIBUTION_END.test(lines[start - 1])) {
      if (ATTRIBUTION_ADDRESS.test(lines[start - 1])) start -= 1;
      else if (
        start > 1 &&
        lines[start - 2].trim() &&
        ATTRIBUTION_ADDRESS.test(`${lines[start - 2]} ${lines[start - 1]}`)
      ) {
        start -= 2;
      }
    }
    cut = Math.min(cut, start);
  }

  const kept = lines.slice(0, cut).join("\n").trim();
  return kept || full;
}

/** Cuts text to `max` characters. `truncated` says whether anything was cut. */
export function capText(text: string, max: number): { text: string; truncated: boolean } {
  return text.length > max ? { text: text.slice(0, max), truncated: true } : { text, truncated: false };
}

/** The attachments' filenames (attachments are not imported, PRD IN-7). */
export function attachmentNames(attachments: readonly { filename?: string | null }[] | null | undefined): string[] {
  return (attachments ?? [])
    .slice(0, MAX_ATTACHMENTS)
    .map((attachment) => oneLine(attachment.filename ?? "", MAX_ATTACHMENT_NAME) || "attachment");
}

/** What a customer reply stores (DB.md §5.8): the new text, the full email and whether either was cut. */
export function replyBodies(email: { text?: string | null; html?: string | null }): {
  content: string;
  bodyText: string;
  isTruncated: boolean;
} {
  const plain = toPlainText(email);
  const content = capText(stripQuotedReply(plain), MAX_INBOUND_CONTENT);
  const body = capText(plain, MAX_INBOUND_BODY);
  return { content: content.text, bodyText: body.text, isTruncated: content.truncated || body.truncated };
}
