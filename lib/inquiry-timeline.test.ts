import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  collapseRange,
  firstNewMessageId,
  messageState,
  SENDING_STALE_MS,
  type EventInput,
  type MessageInput,
} from "@/lib/inquiry-timeline";

const NOW = Date.parse("2026-11-08T12:00:00Z");

const message = (overrides: Partial<MessageInput> = {}): MessageInput => ({
  id: "m1",
  status: "sent",
  created_at: "2026-11-08T10:00:00Z",
  last_attempt_at: "2026-11-08T10:00:00Z",
  sent_at: "2026-11-08T10:00:01Z",
  content: "Hello",
  body_text: "Hello\n\n-- \nAcme",
  error_message: null,
  from_name: "Acme",
  ...overrides,
});

const event = (overrides: Partial<EventInput> = {}): EventInput => ({
  id: "e1",
  type: "archived",
  created_at: "2026-11-08T11:00:00Z",
  ...overrides,
});

describe("messageState", () => {
  it("passes sent and failed through", () => {
    expect(messageState(message({ status: "sent" }), NOW)).toBe("sent");
    expect(messageState(message({ status: "failed" }), NOW)).toBe("failed");
  });

  it("treats a recent sending message as still sending", () => {
    const attempt = new Date(NOW - 30_000).toISOString();
    expect(messageState(message({ status: "sending", last_attempt_at: attempt }), NOW)).toBe("sending");
  });

  it("treats a sending message older than 2 minutes as unknown", () => {
    const attempt = new Date(NOW - SENDING_STALE_MS - 1).toISOString();
    expect(messageState(message({ status: "sending", last_attempt_at: attempt }), NOW)).toBe("unknown");
  });

  it("falls back to created_at when there was no attempt time", () => {
    const created = new Date(NOW - 10 * 60_000).toISOString();
    expect(
      messageState(message({ status: "sending", last_attempt_at: null, created_at: created }), NOW),
    ).toBe("unknown");
  });
});

describe("buildTimeline", () => {
  it("merges replies and status events oldest first", () => {
    const items = buildTimeline(
      [message({ id: "m1", created_at: "2026-11-08T10:00:00Z" }), message({ id: "m2", created_at: "2026-11-08T11:30:00Z" })],
      [event({ id: "e1", type: "marked_answered", created_at: "2026-11-08T09:00:00Z" }), event({ id: "e2", created_at: "2026-11-08T11:00:00Z" })],
      NOW,
    );
    expect(items.map((item) => item.id)).toEqual(["e1", "m1", "e2", "m2"]);
    expect(items.map((item) => item.kind)).toEqual(["event", "message", "event", "message"]);
  });

  it("keeps only the four status event types", () => {
    const items = buildTimeline(
      [],
      [
        event({ id: "a", type: "received" }),
        event({ id: "b", type: "reply_sent" }),
        event({ id: "c", type: "reply_failed" }),
        event({ id: "d", type: "marked_answered" }),
        event({ id: "e", type: "marked_unanswered" }),
        event({ id: "f", type: "archived" }),
        event({ id: "g", type: "restored" }),
        event({ id: "h", type: "something_new" }),
      ],
      NOW,
    );
    expect(items.map((item) => item.id)).toEqual(["d", "e", "f", "g"]);
  });

  it("carries the reply details and the failure reason", () => {
    const [item] = buildTimeline(
      [message({ status: "failed", sent_at: null, error_message: "Domain not verified" })],
      [],
      NOW,
    );
    expect(item).toMatchObject({
      kind: "message",
      state: "failed",
      errorMessage: "Domain not verified",
      content: "Hello",
      bodyText: "Hello\n\n-- \nAcme",
      fromName: "Acme",
      sentAt: null,
    });
  });

  it("includes customer replies at their received time, flagging another sender", () => {
    const inbound = message({
      id: "in",
      direction: "inbound",
      status: "received",
      created_at: "2026-11-08T11:59:00Z",
      received_at: "2026-11-08T10:30:00Z",
      sent_at: null,
      content: "",
      from_email: "Other@Example.com",
      attachment_names: ["a.jpg"],
      is_truncated: true,
    });
    const items = buildTimeline(
      [message({ id: "out", created_at: "2026-11-08T11:00:00Z" }), inbound],
      [],
      NOW,
      "jane@example.com",
    );
    expect(items.map((item) => item.id)).toEqual(["in", "out"]);
    expect(items[0]).toMatchObject({
      direction: "inbound",
      state: "received",
      createdAt: "2026-11-08T10:30:00Z",
      differentSender: true,
      attachmentNames: ["a.jpg"],
      isTruncated: true,
    });
    const same = buildTimeline([{ ...inbound, from_email: "JANE@example.com" }], [], NOW, "jane@example.com");
    expect(same[0]).toMatchObject({ differentSender: false });
  });

  it("labels a restore without an actor as automatic", () => {
    const items = buildTimeline(
      [],
      [
        event({ id: "auto", type: "restored", actor_id: null }),
        event({ id: "owner", type: "restored", actor_id: "u1" }),
        event({ id: "arch", type: "archived", actor_id: null }),
      ],
      NOW,
    );
    expect(items.map((item) => item.kind === "event" && item.automatic)).toEqual([true, false, false]);
  });

  it("returns an empty list for an inquiry with no history", () => {
    expect(buildTimeline([], [], NOW)).toEqual([]);
  });

  it("puts a reply before an event at the exact same instant", () => {
    const at = "2026-11-08T10:00:00Z";
    const items = buildTimeline([message({ id: "m", created_at: at })], [event({ id: "e", created_at: at })], NOW);
    expect(items.map((item) => item.id)).toEqual(["m", "e"]);
  });

  it("marks the owner's replies as outbound", () => {
    expect(buildTimeline([message()], [], NOW)[0]).toMatchObject({ direction: "outbound" });
  });
});

describe("firstNewMessageId", () => {
  const items = buildTimeline(
    [
      message({ id: "r1", direction: "inbound", status: "received", received_at: "2026-11-08T09:00:00Z" }),
      message({ id: "out", created_at: "2026-11-08T10:00:00Z" }),
      message({ id: "r2", direction: "inbound", status: "received", received_at: "2026-11-08T11:00:00Z" }),
    ],
    [],
    NOW,
  );

  it("is the first customer reply after the owner last had the inquiry open", () => {
    expect(firstNewMessageId(items, true, "2026-11-08T10:30:00Z")).toBe("r2");
  });

  it("is the first customer reply when the inquiry was never opened", () => {
    expect(firstNewMessageId(items, true, null)).toBe("r1");
  });

  it("is null when the inquiry is read or nothing is new", () => {
    expect(firstNewMessageId(items, false, null)).toBeNull();
    expect(firstNewMessageId(items, true, "2026-11-08T11:30:00Z")).toBeNull();
  });
});

describe("collapseRange", () => {
  // A thread of messages 0..n-1 (0 = the original inquiry), with no status events.
  const thread = (n: number) => Array.from({ length: n }, (_, i) => i);

  it("shows threads of up to 6 messages in full", () => {
    expect(collapseRange(thread(1))).toBeNull();
    expect(collapseRange(thread(6))).toBeNull();
  });

  it("keeps the original and the latest 4 messages of a longer thread", () => {
    expect(collapseRange(thread(7))).toEqual({ from: 1, to: 3, hiddenMessages: 2 });
    expect(collapseRange(thread(12))).toEqual({ from: 1, to: 8, hiddenMessages: 7 });
  });

  it("hides status events inside the collapsed part, but counts only messages", () => {
    //            0  ev  1  2  ev  3  4  5  6  7
    const entries = [0, null, 1, 2, null, 3, 4, 5, 6, 7];
    // 8 messages: hide 1..3, show 4..7. The two events before message 4 are hidden too.
    expect(collapseRange(entries)).toEqual({ from: 1, to: 6, hiddenMessages: 3 });
  });

  it("hides an event between the last hidden and the first visible message", () => {
    const entries = [0, 1, 2, 3, null, 4, 5, 6, 7];
    // Hide 1..3 and the event right before message 4: the thread shows again at message 4.
    expect(collapseRange(entries)).toEqual({ from: 1, to: 5, hiddenMessages: 3 });
  });

  it("never hides the first new message or anything after it", () => {
    expect(collapseRange(thread(10), 3)).toEqual({ from: 1, to: 3, hiddenMessages: 2 });
    expect(collapseRange(thread(10), 1)).toBeNull();
    // A new message that is already in the visible tail changes nothing.
    expect(collapseRange(thread(10), 8)).toEqual({ from: 1, to: 6, hiddenMessages: 5 });
  });
});
