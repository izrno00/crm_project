import { describe, expect, it } from "vitest";
import {
  buildReplyText,
  businessLogoUrl,
  defaultSignature,
  quoteLines,
  quoteSource,
  replySubject,
  signatureFor,
  threadHeaders,
} from "@/lib/email/reply-content";

describe("replySubject", () => {
  it("prefixes Re: to the inquiry subject", () => {
    expect(replySubject("Quote for a renovation")).toBe("Re: Quote for a renovation");
  });

  it("does not add a second Re:", () => {
    expect(replySubject("Re: Quote")).toBe("Re: Quote");
    expect(replySubject("RE: Quote")).toBe("RE: Quote");
  });

  it("keeps the subject on one line", () => {
    expect(replySubject("Line one\r\nline two")).toBe("Re: Line one line two");
  });
});

describe("signatures", () => {
  it("defaults to the owner name and the business name", () => {
    expect(defaultSignature("Ana Horvat", "Acme Plumbing")).toBe("Ana Horvat\nAcme Plumbing");
    expect(defaultSignature("", "Acme Plumbing")).toBe("Acme Plumbing");
  });

  it("uses the business's own signature when it has one", () => {
    expect(signatureFor({ signature: "Best,\r\nThe Acme team", name: "Acme" }, "Ana")).toBe(
      "Best,\nThe Acme team",
    );
    expect(signatureFor({ signature: null, name: "Acme" }, "Ana")).toBe("Ana\nAcme");
    expect(signatureFor({ signature: "   ", name: "Acme" }, "Ana")).toBe("Ana\nAcme");
  });
});

describe("buildReplyText", () => {
  it("puts the AI note on its own line under the signature, before the quote", () => {
    const parts = {
      content: "Hi Ana,\n\nYes, we can help.",
      signature: "Marko\nAcme Plumbing",
      customerName: "Ana Horvat",
      receivedAt: "7 Nov 2026, 14:05",
      original: "Could you send me a quote?",
    };

    expect(buildReplyText({ ...parts, aiNote: true })).toBe(
      [
        "Hi Ana,",
        "",
        "Yes, we can help.",
        "",
        "Marko",
        "Acme Plumbing",
        "This reply was prepared with the help of AI.",
        "",
        "On 7 Nov 2026, 14:05, Ana Horvat wrote:",
        "> Could you send me a quote?",
      ].join("\n"),
    );
    // Manual replies: no note, the same text as before.
    expect(buildReplyText({ ...parts, aiNote: false })).toBe(buildReplyText(parts));
    expect(buildReplyText(parts)).not.toContain("AI");
  });

  it("is the reply, the signature, then the quoted original", () => {
    const text = buildReplyText({
      content: "Hi Ana,\r\n\r\nYes, we can help.\n",
      signature: "Marko\nAcme Plumbing",
      customerName: "Ana Horvat",
      receivedAt: "7 Nov 2026, 14:05",
      original: "Hello,\n\nCould you send me a quote?",
    });

    expect(text).toBe(
      [
        "Hi Ana,",
        "",
        "Yes, we can help.",
        "",
        "Marko",
        "Acme Plumbing",
        "",
        "On 7 Nov 2026, 14:05, Ana Horvat wrote:",
        "> Hello,",
        ">",
        "> Could you send me a quote?",
      ].join("\n"),
    );
  });

  it("quotes every line", () => {
    expect(quoteLines("a\r\n\r\nb")).toBe("> a\n>\n> b");
  });
});

describe("quoteSource", () => {
  const inquiry = { customerName: "Ana Horvat", createdAt: "2026-11-01T10:00:00Z", message: "Original" };
  const reply = (at: string, content: string, fromName: string | null = null) => ({
    fromName,
    receivedAt: at,
    createdAt: at,
    content,
  });

  it("quotes the original inquiry until the customer replies", () => {
    expect(quoteSource(inquiry, [])).toEqual({ name: "Ana Horvat", at: inquiry.createdAt, text: "Original" });
  });

  it("quotes the customer's latest reply, whatever the input order", () => {
    const replies = [
      reply("2026-11-03T09:00:00Z", "Second", "Ana H."),
      reply("2026-11-02T09:00:00Z", "First"),
    ];
    expect(quoteSource(inquiry, replies)).toEqual({ name: "Ana H.", at: "2026-11-03T09:00:00Z", text: "Second" });
  });

  it("falls back to the customer's name and skips replies without text", () => {
    const replies = [reply("2026-11-02T09:00:00Z", "Has text", "  "), reply("2026-11-04T09:00:00Z", "  ")];
    expect(quoteSource(inquiry, replies)).toEqual({ name: "Ana Horvat", at: "2026-11-02T09:00:00Z", text: "Has text" });
    expect(quoteSource(inquiry, [reply("2026-11-04T09:00:00Z", "")]).text).toBe("Original");
  });
});

describe("threadHeaders", () => {
  const id = (n: number) => `<m${n}@mail.example.com>`;

  it("has no headers for the first reply", () => {
    expect(threadHeaders([])).toBeNull();
  });

  it("replies to the latest message and references the whole short thread", () => {
    expect(threadHeaders([id(1)])).toEqual({ inReplyTo: id(1), references: id(1) });
    expect(threadHeaders([id(1), id(2), id(3)])).toEqual({
      inReplyTo: id(3),
      references: `${id(1)} ${id(2)} ${id(3)}`,
    });
  });

  it("keeps the first id plus the latest 10 in a long thread", () => {
    const ids = Array.from({ length: 15 }, (_, i) => id(i + 1));
    const headers = threadHeaders(ids)!;
    expect(headers.inReplyTo).toBe(id(15));
    expect(headers.references.split(" ")).toEqual([id(1), ...ids.slice(5)]);
  });

  it("does not repeat the first id when exactly 10 remain", () => {
    const ids = Array.from({ length: 10 }, (_, i) => id(i + 1));
    expect(threadHeaders(ids)!.references.split(" ")).toEqual(ids);
  });

  it("skips malformed ids and duplicates, so nothing can break the header", () => {
    expect(
      threadHeaders(["no-brackets@x", "<a b@x>", "<ok@x>\r\nBcc: evil@x", id(1), id(1), " <m2@x> "]),
    ).toEqual({ inReplyTo: "<m2@x>", references: `${id(1)} <m2@x>` });
    expect(threadHeaders(["", "nope"])).toBeNull();
  });
});

describe("businessLogoUrl", () => {
  it("builds the public storage URL", () => {
    expect(businessLogoUrl("biz-1/logo-1.png", "https://abc.supabase.co/")).toBe(
      "https://abc.supabase.co/storage/v1/object/public/business-logos/biz-1/logo-1.png",
    );
  });

  it("returns null without a logo", () => {
    expect(businessLogoUrl(null, "https://abc.supabase.co")).toBeNull();
    expect(businessLogoUrl("biz-1/logo.png", undefined)).toBeNull();
  });
});
