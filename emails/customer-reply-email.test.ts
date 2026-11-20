import { describe, expect, it } from "vitest";
import { renderCustomerReplyEmail, type CustomerReplyEmailProps } from "@/emails/customer-reply-email";
import { renderMisdirectedReplyEmail } from "@/emails/misdirected-reply-email";
import { en } from "@/lib/strings/en";

const props: CustomerReplyEmailProps = {
  brand: "Flowdesk",
  businessName: "Test Business A",
  customerName: "Ana Horvat",
  subject: "Quote for a renovation project",
  replyPreview: "Thanks!\nTuesday works for me.",
  receivedAt: "20 Nov 2026, 14:05",
  openUrl: "https://app.example.com/inquiries/3f2a",
};

describe("customer-replied notification email", () => {
  it("renders the name, subject, preview, time and link in HTML and plain text", async () => {
    const { html, text } = await renderCustomerReplyEmail(props);
    for (const part of [
      "Ana Horvat",
      "Quote for a renovation project",
      "Tuesday works for me.",
      "20 Nov 2026, 14:05",
      "Test Business A",
    ]) {
      expect(html).toContain(part);
      // The plain-text conversion upper-cases headings.
      expect(text.toLowerCase()).toContain(part.toLowerCase());
    }
    expect(html).toContain('href="https://app.example.com/inquiries/3f2a"');
    expect(text).toContain("https://app.example.com/inquiries/3f2a");
    expect(text).toContain("Settings → Email");
    expect(text).not.toMatch(/<\/?[a-z][^>]*>/i);
  });

  it("says so when the reply had no text", async () => {
    const { html } = await renderCustomerReplyEmail({ ...props, replyPreview: "" });
    expect(html).toContain(en.emails.customerReply.noText);
  });

  it("renders customer text as text, never as HTML", async () => {
    const { html } = await renderCustomerReplyEmail({
      ...props,
      customerName: "<script>alert(1)</script>",
      replyPreview: "<img src=x onerror=alert(1)> <a href='https://evil.example'>x</a>",
    });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toMatch(/<a\s[^>]*evil\.example/i);
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("misdirected-reply email", () => {
  it("explains that the email did not reach the customer and links to the inquiry", async () => {
    const { html, text } = await renderMisdirectedReplyEmail({
      brand: "Flowdesk",
      businessName: "Test Business A",
      customerName: "Ana Horvat",
      subject: "Quote for a renovation project",
      openUrl: "https://app.example.com/inquiries/3f2a",
    });
    expect(html).toContain("didn&#x27;t reach Ana Horvat");
    expect(text.toLowerCase()).toContain("didn't reach ana horvat");
    expect(text).toContain("Quote for a renovation project");
    expect(html).toContain('href="https://app.example.com/inquiries/3f2a"');
  });
});
