import { describe, expect, it } from "vitest";
import {
  attachmentNames,
  capText,
  headerValue,
  isAutomatedEmail,
  MAX_INBOUND_BODY,
  MAX_INBOUND_CONTENT,
  normalizeMessageId,
  parseMailbox,
  replyBodies,
  stripQuotedReply,
  threadIdsFromHeaders,
  toPlainText,
} from "@/lib/inbound/parse";
import { en } from "@/lib/strings/en";

describe("parseMailbox", () => {
  it("reads a name and an address", () => {
    expect(parseMailbox("Jane Doe <Jane@Example.com>")).toEqual({ name: "Jane Doe", email: "jane@example.com" });
    expect(parseMailbox('"Doe, Jane" <jane@example.com>')).toEqual({ name: "Doe, Jane", email: "jane@example.com" });
    expect(parseMailbox("<jane@example.com>")).toEqual({ name: null, email: "jane@example.com" });
    expect(parseMailbox(" jane@example.com ")).toEqual({ name: null, email: "jane@example.com" });
  });

  it("returns null without an address", () => {
    expect(parseMailbox("Jane Doe")).toBeNull();
    expect(parseMailbox("")).toBeNull();
    expect(parseMailbox(null)).toBeNull();
  });

  it("never keeps a line break in the name", () => {
    expect(parseMailbox("Jane\r\nBcc: x@y.z <jane@example.com>")?.name).not.toMatch(/[\r\n]/);
  });
});

describe("headers", () => {
  const headers = {
    "In-Reply-To": "<b@flowdesk.test>",
    References: "<a@flowdesk.test> <b@flowdesk.test>\r\n <bad id@x> <c,d@x>",
  };

  it("matches header names case-insensitively", () => {
    expect(headerValue(headers, "in-reply-to")).toBe("<b@flowdesk.test>");
    expect(headerValue(headers, "x-missing")).toBe("");
    expect(headerValue(null, "references")).toBe("");
  });

  it("collects thread ids: In-Reply-To first, then References newest first, no duplicates", () => {
    expect(threadIdsFromHeaders(headers)).toEqual(["<b@flowdesk.test>", "<a@flowdesk.test>"]);
    expect(threadIdsFromHeaders({})).toEqual([]);
  });

  it("normalises a Message-ID", () => {
    expect(normalizeMessageId("<abc@mail.gmail.com>")).toBe("<abc@mail.gmail.com>");
    expect(normalizeMessageId("abc@mail.gmail.com")).toBe("<abc@mail.gmail.com>");
    expect(normalizeMessageId("<a b@x>")).toBeNull();
    expect(normalizeMessageId("")).toBeNull();
  });
});

describe("isAutomatedEmail", () => {
  const from = "Jane <jane@example.com>";

  it("treats a normal reply as human", () => {
    expect(isAutomatedEmail({ "Content-Type": "text/plain" }, from)).toBe(false);
    expect(isAutomatedEmail({ "Auto-Submitted": "no" }, from)).toBe(false);
    expect(isAutomatedEmail(null, from)).toBe(false);
  });

  it("detects auto-replies, bulk mail and bounces", () => {
    expect(isAutomatedEmail({ "Auto-Submitted": "auto-replied" }, from)).toBe(true);
    expect(isAutomatedEmail({ "X-Autoreply": "yes" }, from)).toBe(true);
    expect(isAutomatedEmail({ "x-autorespond": "" }, from)).toBe(true);
    expect(isAutomatedEmail({ Precedence: "Bulk" }, from)).toBe(true);
    expect(isAutomatedEmail({ precedence: "auto_reply" }, from)).toBe(true);
    expect(isAutomatedEmail({ "Content-Type": "multipart/report; report-type=delivery-status" }, from)).toBe(true);
    expect(isAutomatedEmail({}, "Mail Delivery System <MAILER-DAEMON@mx.example.com>")).toBe(true);
    expect(isAutomatedEmail({}, "postmaster@example.com")).toBe(true);
  });

  it("does not guess from the subject or a normal Precedence", () => {
    expect(isAutomatedEmail({ Precedence: "first-class" }, from)).toBe(false);
  });
});

describe("toPlainText", () => {
  it("prefers the text part and normalises line breaks", () => {
    expect(toPlainText({ text: "Hello\r\nthere  \r\n", html: "<p>ignored</p>" })).toBe("Hello\nthere");
  });

  it("converts HTML when there is no text part, without images", () => {
    const text = toPlainText({
      text: "",
      html: '<div><p>Hi <b>there</b></p><img src="data:image/png;base64,AAAA"><p>Thanks</p><script>alert(1)</script></div>',
    });
    expect(text).toContain("Hi there");
    expect(text).toContain("Thanks");
    expect(text).not.toContain("data:image");
    expect(text).not.toMatch(/<\/?[a-z]/i);
  });

  it("is empty when there is nothing", () => {
    expect(toPlainText({ text: null, html: null })).toBe("");
  });
});

describe("stripQuotedReply", () => {
  it("cuts a Gmail quote", () => {
    const text = [
      "Thanks, Tuesday works for me.",
      "",
      "On Fri, 20 Nov 2026 at 14:05, Acme Plumbing <onboarding@resend.dev> wrote:",
      "> Hi Jane,",
      "> Could we come by on Tuesday?",
    ].join("\n");
    expect(stripQuotedReply(text)).toBe("Thanks, Tuesday works for me.");
  });

  it("cuts a Gmail quote header wrapped over two lines", () => {
    const text = [
      "Sounds good.",
      "",
      "On Fri, 20 Nov 2026 at 14:05, Acme Plumbing <",
      "onboarding@resend.dev> wrote:",
      "",
      "> Hi",
    ].join("\n");
    expect(stripQuotedReply(text)).toBe("Sounds good.");
  });

  it("cuts an Outlook quote", () => {
    const text = [
      "Yes please, go ahead.",
      "",
      "Jane",
      "",
      "________________________________",
      "From: Acme Plumbing <onboarding@resend.dev>",
      "Sent: Friday, November 20, 2026 2:05 PM",
      "To: Jane Doe <jane@example.com>",
      "Subject: Re: Leaking tap",
      "",
      "Hi Jane,",
    ].join("\n");
    expect(stripQuotedReply(text)).toBe("Yes please, go ahead.\n\nJane");
  });

  it("cuts an Outlook header block without a divider", () => {
    const text = ["Great.", "", "From: Acme <a@b.c>", "Sent: Friday", "To: Jane", "", "Hi"].join("\n");
    expect(stripQuotedReply(text)).toBe("Great.");
  });

  it("cuts -----Original Message-----", () => {
    expect(stripQuotedReply("Ok!\n\n-----Original Message-----\nFrom: x")).toBe("Ok!");
  });

  it("cuts an Apple Mail quote", () => {
    const text = [
      "Perfect, see you then.",
      "",
      "Sent from my iPhone",
      "",
      "> On 20 Nov 2026, at 14:05, Acme Plumbing <onboarding@resend.dev> wrote:",
      ">",
      "> Hi Jane,",
    ].join("\n");
    expect(stripQuotedReply(text)).toBe("Perfect, see you then.\n\nSent from my iPhone");
  });

  it("cuts at our own quote header", () => {
    const header = en.emails.reply.quoteHeader("20 Nov 2026, 14:05", "Jane Doe");
    expect(stripQuotedReply(`New question.\n\n${header}\n> Old text`)).toBe("New question.");
  });

  it("cuts a non-English Gmail quote header wrapped over two lines", () => {
    const text = [
      "test reply",
      "",
      "pet, 20. stu 2026. u 17:31 Test Business A <onboarding@resend.dev> napisao",
      "je:",
      "",
      "> Hi! This is a real Flowdesk reply.",
      ">",
      "> On Fri, 20 Nov 2026, E2E Tester wrote:",
      "> > Hi",
    ].join("\n");
    expect(stripQuotedReply(text)).toBe("test reply");
  });

  it("cuts a non-English quote header on one line", () => {
    const text = [
      "Danke!",
      "",
      "Am Fr., 20. Nov. 2026 um 17:31 Uhr schrieb Acme <a@b.c>:",
      "> Hallo",
    ].join("\n");
    expect(stripQuotedReply(text)).toBe("Danke!");
  });

  it("keeps a line ending with a colon that names no address", () => {
    const text = ["Here is what you asked:", "", "> Do you work weekends?"].join("\n");
    expect(stripQuotedReply(text)).toBe("Here is what you asked:");
  });

  it("keeps inline answers between quoted lines", () => {
    const text = ["> Does Tuesday work?", "Yes", "> Morning or afternoon?", "Morning"].join("\n");
    expect(stripQuotedReply(text)).toBe(text);
  });

  it("leaves a reply without a quote unchanged", () => {
    expect(stripQuotedReply("Just a plain answer.\nSecond line.")).toBe("Just a plain answer.\nSecond line.");
  });

  it("returns the full text when it is only a quote", () => {
    const text = "On Fri, 20 Nov 2026, Acme <a@b.c> wrote:\n> Hi";
    expect(stripQuotedReply(text)).toBe(text);
  });
});

describe("limits and attachments", () => {
  it("cuts long text and says so", () => {
    expect(capText("abcdef", 3)).toEqual({ text: "abc", truncated: true });
    expect(capText("abc", 3)).toEqual({ text: "abc", truncated: false });
  });

  it("marks a reply as shortened when the content or the full email is cut", () => {
    expect(replyBodies({ text: "short" })).toEqual({ content: "short", bodyText: "short", isTruncated: false });
    const long = replyBodies({ text: "x".repeat(MAX_INBOUND_CONTENT + 5) });
    expect(long.content).toHaveLength(MAX_INBOUND_CONTENT);
    expect(long.isTruncated).toBe(true);
    const huge = replyBodies({ text: `hi\n\nOn Mon, X <a@b.c> wrote:\n${"> q\n".repeat(MAX_INBOUND_BODY / 3)}` });
    expect(huge.content).toBe("hi");
    expect(huge.bodyText).toHaveLength(MAX_INBOUND_BODY);
    expect(huge.isTruncated).toBe(true);
  });

  it("lists attachment names, with a fallback for unnamed ones", () => {
    expect(attachmentNames([{ filename: "photo.jpg" }, { filename: null }, { filename: "a\r\nb.pdf" }])).toEqual([
      "photo.jpg",
      "attachment",
      "a b.pdf",
    ]);
    expect(attachmentNames(undefined)).toEqual([]);
  });
});
