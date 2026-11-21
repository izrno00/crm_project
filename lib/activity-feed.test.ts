import { describe, expect, it } from "vitest";
import { feedEntryKind, toActivityEvent, type ActivityFeedRow } from "@/lib/activity-feed";
import { en } from "@/lib/strings/en";

const row = (overrides: Partial<ActivityFeedRow> = {}): ActivityFeedRow => ({
  id: "event-1",
  type: "reply_sent",
  created_at: "2026-11-21T09:24:00Z",
  inquiry_id: "inquiry-1",
  inquiry: { customer_name: "Ana", subject: "Deep clean" },
  message: { ai_job_id: null },
  ...overrides,
});

describe("toActivityEvent", () => {
  it("maps the row and marks an event whose message has an AI job as byAi", () => {
    expect(toActivityEvent(row({ message: { ai_job_id: "job-1" } }))).toEqual({
      id: "event-1",
      type: "reply_sent",
      createdAt: "2026-11-21T09:24:00Z",
      inquiryId: "inquiry-1",
      customerName: "Ana",
      subject: "Deep clean",
      byAi: true,
    });
  });

  it("is not byAi for a manual message or an event without a message", () => {
    expect(toActivityEvent(row()).byAi).toBe(false);
    expect(toActivityEvent(row({ type: "received", message: null })).byAi).toBe(false);
  });

  it("accepts embedded relations returned as arrays", () => {
    const event = toActivityEvent(
      row({
        inquiry: [{ customer_name: "Ana", subject: "Deep clean" }],
        message: [{ ai_job_id: "job-1" }],
      }),
    );
    expect(event.customerName).toBe("Ana");
    expect(event.byAi).toBe(true);
  });

  it("falls back to empty strings when the inquiry is missing", () => {
    const event = toActivityEvent(row({ inquiry: null }));
    expect(event.customerName).toBe("");
    expect(event.subject).toBe("");
  });
});

describe("feedEntryKind", () => {
  it("reads a sent AI message as 'AI replied to {name}' (PRD AI-27)", () => {
    const kind = feedEntryKind({ type: "reply_sent", byAi: true });
    expect(kind).toBe("ai_replied");
    expect(en.dashboard.feed.events[kind]("Ana")).toBe("AI replied to Ana");
  });

  it("keeps the normal text for manual replies and for a failed AI send", () => {
    expect(feedEntryKind({ type: "reply_sent", byAi: false })).toBe("reply_sent");
    expect(feedEntryKind({ type: "reply_failed", byAi: true })).toBe("reply_failed");
    expect(en.dashboard.feed.events.reply_failed("Ana")).toBe("Reply to Ana failed to send");
  });
});
