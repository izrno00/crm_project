import { describe, expect, it, vi } from "vitest";

// The module is server-only; the marker package throws outside a React Server environment.
vi.mock("server-only", () => ({}));

import { composeReplyEmail, type ComposeReplyInput } from "@/lib/email/outgoing-reply";

const TOKEN = "0123456789abcdef0123456789abcdef";
const MESSAGE_ID = "11111111-2222-4333-8444-555555555555";

const base: ComposeReplyInput = {
  business: {
    name: "Acme Plumbing",
    signature: null,
    logo_path: null,
    timezone: "Europe/Zagreb",
    sender_name: "Acme Plumbing",
    sender_email: "acme@mail.flowdesk.invalid",
    email: "owner@acme.test",
    reply_to_email: null,
    bcc_replies: true,
  },
  ownerName: "Marko Kovač",
  inquiry: {
    customerName: "Ana Horvat",
    customerEmail: "ana@example.test",
    subject: "Quote for a renovation",
    message: "Hello,\nCould you send me a quote?",
    createdAt: "2026-11-07T13:05:00Z",
    replyToken: TOKEN,
  },
  thread: [],
  content: "Hi Ana,\n\nYes, we can help.",
  messageId: MESSAGE_ID,
  aiNote: false,
  // Development mode: Resend's shared sender, the managed receiving domain.
  env: { resendFromEmail: "onboarding@resend.dev", inboundDomain: "in.flowdesk.test" },
  supabaseUrl: "https://abc.supabase.co",
};

// A follow-up's thread: a sent reply, a failed one (not threaded), and a customer reply (quoted).
const followUpThread: ComposeReplyInput["thread"] = [
  {
    direction: "outbound",
    status: "sent",
    rfc_message_id: "<first@resend.dev>",
    content: "Our first answer",
    from_name: "Acme Plumbing",
    received_at: null,
    created_at: "2026-11-07T13:10:00Z",
  },
  {
    direction: "outbound",
    status: "failed",
    rfc_message_id: "<failed@resend.dev>",
    content: "A failed answer",
    from_name: "Acme Plumbing",
    received_at: null,
    created_at: "2026-11-07T14:00:00Z",
  },
  {
    direction: "inbound",
    status: "received",
    rfc_message_id: "<cust-1@mail.example>",
    content: "Tuesday works for me.",
    from_name: "Ana H.",
    received_at: "2026-11-08T09:30:00Z",
    created_at: "2026-11-08T09:30:05Z",
  },
];

describe("composeReplyEmail", () => {
  it("builds a first reply exactly as sendReply did before the refactor", async () => {
    const { email, snapshot } = await composeReplyEmail(base);

    expect(email).toMatchObject({
      from: "Acme Plumbing <onboarding@resend.dev>",
      to: "ana@example.test",
      replyTo: `reply+${TOKEN}@in.flowdesk.test`,
      bcc: "owner@acme.test",
      subject: "Re: Quote for a renovation",
      rfcMessageId: `<${MESSAGE_ID}@resend.dev>`,
      thread: null,
    });
    expect(email.text).toBe(
      [
        "Hi Ana,",
        "",
        "Yes, we can help.",
        "",
        "Marko Kovač",
        "Acme Plumbing",
        "",
        "On 7 Nov 2026, 14:05, Ana Horvat wrote:",
        "> Hello,",
        "> Could you send me a quote?",
      ].join("\n"),
    );
    expect(email.html).toContain("Yes, we can help.");

    expect(snapshot).toEqual({
      from_name: "Acme Plumbing",
      from_email: "onboarding@resend.dev",
      to_email: "ana@example.test",
      reply_to_email: `reply+${TOKEN}@in.flowdesk.test`,
      bcc_email: "owner@acme.test",
      subject: "Re: Quote for a renovation",
      content: "Hi Ana,\n\nYes, we can help.",
      body_text: email.text,
      body_html: email.html,
      rfc_message_id: `<${MESSAGE_ID}@resend.dev>`,
      in_reply_to: null,
      references_header: null,
    });
  });

  it("threads a follow-up and quotes the customer's latest reply", async () => {
    const { email, snapshot } = await composeReplyEmail({ ...base, thread: followUpThread });

    // Sent replies and customer replies thread it; the failed reply does not.
    expect(email.thread).toEqual({
      inReplyTo: "<cust-1@mail.example>",
      references: "<first@resend.dev> <cust-1@mail.example>",
    });
    expect(snapshot.in_reply_to).toBe("<cust-1@mail.example>");
    expect(snapshot.references_header).toBe("<first@resend.dev> <cust-1@mail.example>");
    expect(email.text).toContain("On 8 Nov 2026, 10:30, Ana H. wrote:\n> Tuesday works for me.");
    expect(email.text).not.toContain("Could you send me a quote?");
  });

  it("uses the business's own signature, logo and Reply-To fallback", async () => {
    const { email } = await composeReplyEmail({
      ...base,
      business: { ...base.business, signature: "Best,\nThe Acme team", logo_path: "b/logo.png", bcc_replies: false },
      env: { resendFromEmail: "onboarding@resend.dev" },
    });
    expect(email.text).toContain("Best,\nThe Acme team");
    expect(email.text).not.toContain("Marko Kovač");
    expect(email.html).toContain("https://abc.supabase.co/storage/v1/object/public/business-logos/b/logo.png");
    // Without a receiving domain, Reply-To falls back to the business email (Tech.md §8.1).
    expect(email.replyTo).toBe("owner@acme.test");
    expect(email.bcc).toBeNull();
  });

  it("adds the AI note only when asked, in the text and the HTML", async () => {
    const note = "This reply was prepared with the help of AI.";
    const manual = await composeReplyEmail(base);
    expect(manual.email.text).not.toContain(note);
    expect(manual.email.html).not.toContain(note);

    const ai = await composeReplyEmail({ ...base, aiNote: true });
    expect(ai.email.text).toContain(`Marko Kovač\nAcme Plumbing\n${note}\n\nOn 7 Nov 2026, 14:05`);
    expect(ai.email.html).toContain(note);
    // Everything else is the same email.
    expect(ai.email.text.replace(`\n${note}`, "")).toBe(manual.email.text);
    expect({ ...ai.email, text: "", html: "" }).toEqual({ ...manual.email, text: "", html: "" });
  });
});
