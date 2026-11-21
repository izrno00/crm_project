import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  pendingAiJob,
  timelineSide,
  type AiJobInput,
  type EventInput,
  type MessageInput,
} from "@/lib/inquiry-timeline";

// AI activity in the conversation (PRD DET-4g, AI-19, AI-23 to AI-25; Tech.md §11.4).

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

const job = (overrides: Partial<AiJobInput> = {}): AiJobInput => ({
  id: "j1",
  kind: "reply",
  status: "scheduled",
  due_at: "2026-11-08T12:05:00Z",
  cancel_reason: null,
  skip_code: null,
  skip_reason: null,
  error_message: null,
  finished_at: null,
  updated_at: "2026-11-08T10:00:00Z",
  created_at: "2026-11-08T10:00:00Z",
  ...overrides,
});

const outbound = (items: ReturnType<typeof buildTimeline>) =>
  items.flatMap((item) => (item.kind === "message" && item.direction === "outbound" ? [item] : []));

describe("AI messages in the timeline", () => {
  it("gives a message with ai_job_id its job's kind, and null to the owner's own reply", () => {
    const items = buildTimeline(
      [
        message({ id: "ai1", ai_job_id: "j1" }),
        message({ id: "ai2", ai_job_id: "j2", created_at: "2026-11-08T10:30:00Z" }),
        message({ id: "own", created_at: "2026-11-08T11:00:00Z" }),
      ],
      [],
      NOW,
      "",
      [job({ id: "j1", status: "sent" }), job({ id: "j2", kind: "follow_up_1", status: "sent" })],
    );
    expect(outbound(items).map((item) => item.ai)).toEqual(["reply", "follow_up_1", null]);
  });

  it("marks a failed AI message as retrying while its job is still pending", () => {
    for (const status of ["scheduled", "running", "sending"] as const) {
      const [item] = buildTimeline(
        [message({ status: "failed", sent_at: null, ai_job_id: "j1" })],
        [],
        NOW,
        "",
        [job({ status })],
      );
      expect(item).toMatchObject({ state: "failed", ai: "reply", aiRetrying: true });
    }
  });

  it("treats a failed AI message whose job failed as a final failure", () => {
    const [item] = buildTimeline(
      [message({ status: "failed", sent_at: null, ai_job_id: "j1", error_message: "Rejected" })],
      [],
      NOW,
      "",
      [job({ status: "failed", finished_at: "2026-11-08T10:20:00Z" })],
    );
    expect(item).toMatchObject({ state: "failed", aiRetrying: false, errorMessage: "Rejected" });
  });

  it("never marks a sent AI message or the owner's failed reply as retrying", () => {
    const items = buildTimeline(
      [message({ id: "ai", ai_job_id: "j1" }), message({ id: "own", status: "failed", sent_at: null })],
      [],
      NOW,
      "",
      [job({ status: "scheduled" })],
    );
    expect(outbound(items).map((item) => item.aiRetrying)).toEqual([false, false]);
  });

  it("shows a cancelled follow-up as a chip at the time it was cancelled", () => {
    const items = buildTimeline(
      [message({ id: "ai", ai_job_id: "j1" })],
      [event({ id: "e", created_at: "2026-11-08T11:30:00Z" })],
      NOW,
      "",
      [
        job({ id: "j1", status: "sent" }),
        job({
          id: "j2",
          kind: "follow_up_1",
          status: "cancelled",
          cancel_reason: "customer_reply",
          finished_at: "2026-11-08T11:00:00Z",
          updated_at: "2026-11-08T11:00:05Z",
        }),
      ],
    );
    expect(items.map((item) => item.id)).toEqual(["ai", "j2", "e"]);
    expect(items[1]).toEqual({
      kind: "ai_job",
      id: "j2",
      createdAt: "2026-11-08T11:00:00Z",
      jobKind: "follow_up_1",
      status: "cancelled",
      skipCode: null,
      skipReason: null,
      cancelReason: "customer_reply",
      errorMessage: null,
    });
  });

  it("keeps the AI's reason only for an ai_decision skip", () => {
    const items = buildTimeline([], [], NOW, "", [
      job({
        id: "a",
        status: "skipped",
        skip_code: "ai_decision",
        skip_reason: " Looks like spam. ",
        finished_at: "2026-11-08T10:01:00Z",
      }),
      job({ id: "b", status: "skipped", skip_code: "daily_limit", finished_at: "2026-11-08T10:02:00Z" }),
      job({ id: "c", status: "skipped", skip_code: "ai_refused", finished_at: "2026-11-08T10:03:00Z" }),
    ]);
    expect(items.map((item) => item.kind === "ai_job" && [item.skipCode, item.skipReason])).toEqual([
      ["ai_decision", "Looks like spam."],
      ["daily_limit", null],
      ["ai_refused", null],
    ]);
  });

  it("shows a failed job without a message with its plain-language reason", () => {
    const [item] = buildTimeline([], [], NOW, "", [
      job({ status: "failed", error_message: "The AI service was too busy.", finished_at: "2026-11-08T10:20:00Z" }),
    ]);
    expect(item).toMatchObject({ kind: "ai_job", status: "failed", errorMessage: "The AI service was too busy." });
  });

  it("falls back to updated_at when a finished job has no finished_at", () => {
    const [item] = buildTimeline([], [], NOW, "", [
      job({ status: "cancelled", cancel_reason: "owner_cancelled", updated_at: "2026-11-08T10:40:00Z" }),
    ]);
    expect(item?.createdAt).toBe("2026-11-08T10:40:00Z");
  });

  it("never makes a chip for a job that has a message, nor for a pending or sent job", () => {
    const items = buildTimeline(
      [message({ id: "m", status: "failed", sent_at: null, ai_job_id: "failed-with-message" })],
      [],
      NOW,
      "",
      [
        job({ id: "failed-with-message", status: "failed", finished_at: "2026-11-08T10:20:00Z" }),
        job({ id: "sent", status: "sent", finished_at: "2026-11-08T10:21:00Z" }),
        job({ id: "pending", status: "scheduled" }),
        job({ id: "running", status: "running" }),
      ],
    );
    expect(items.map((item) => item.id)).toEqual(["m"]);
  });

  it("drops an unknown cancel reason or skip code instead of passing it on", () => {
    const items = buildTimeline([], [], NOW, "", [
      job({ id: "a", status: "cancelled", cancel_reason: "something_new", finished_at: "2026-11-08T10:01:00Z" }),
      job({
        id: "b",
        status: "skipped",
        skip_code: "something_new",
        skip_reason: "x",
        finished_at: "2026-11-08T10:02:00Z",
      }),
    ]);
    expect(items).toMatchObject([
      { status: "cancelled", cancelReason: null },
      { status: "skipped", skipCode: null, skipReason: null },
    ]);
  });

  it("leaves an inquiry without AI exactly as before", () => {
    const items = buildTimeline([message()], [event()], NOW);
    expect(items.map((item) => item.kind)).toEqual(["message", "event"]);
    expect(outbound(items)[0]).toMatchObject({ ai: null, aiRetrying: false });
  });
});

describe("pendingAiJob", () => {
  it("is the scheduled job that has no message yet", () => {
    expect(pendingAiJob([job({ id: "j1", kind: "follow_up_1" })], [])).toEqual({
      id: "j1",
      kind: "follow_up_1",
      status: "scheduled",
      dueAt: "2026-11-08T12:05:00Z",
    });
  });

  it("includes a job being written or going out", () => {
    expect(pendingAiJob([job({ status: "running" })], [])?.status).toBe("running");
    expect(pendingAiJob([job({ status: "sending" })], [])?.status).toBe("sending");
  });

  it("is null for a scheduled job whose message failed: the message shows the retry", () => {
    expect(
      pendingAiJob([job({ status: "scheduled" })], [message({ status: "failed", sent_at: null, ai_job_id: "j1" })]),
    ).toBeNull();
  });

  it("ignores finished jobs", () => {
    const finished = (["sent", "skipped", "cancelled", "failed"] as const).map((status, i) =>
      job({ id: `j${i}`, status, finished_at: "2026-11-08T10:00:00Z" }),
    );
    expect(pendingAiJob(finished, [])).toBeNull();
    expect(pendingAiJob([], [])).toBeNull();
  });

  it("picks the job due first when more than one is pending", () => {
    const jobs = [
      job({ id: "later", kind: "follow_up_2", due_at: "2026-11-10T12:00:00Z" }),
      job({ id: "sooner", kind: "follow_up_1", due_at: "2026-11-09T12:00:00Z" }),
    ];
    expect(pendingAiJob(jobs, [])?.id).toBe("sooner");
  });

  it("does not put the pending job into the timeline", () => {
    expect(buildTimeline([], [], NOW, "", [job()])).toEqual([]);
  });
});

describe("timelineSide", () => {
  it("puts AI messages on the owner side, customer replies left, chips and events centred", () => {
    const items = buildTimeline(
      [
        message({ id: "ai", ai_job_id: "j1" }),
        message({ id: "in", direction: "inbound", status: "received", created_at: "2026-11-08T10:10:00Z" }),
      ],
      [event({ id: "e", created_at: "2026-11-08T10:20:00Z" })],
      NOW,
      "",
      [
        job({ id: "j1", status: "sent" }),
        job({
          id: "j2",
          kind: "follow_up_1",
          status: "cancelled",
          cancel_reason: "customer_reply",
          finished_at: "2026-11-08T10:15:00Z",
        }),
      ],
    );
    expect(items.map((item) => [item.id, timelineSide(item)])).toEqual([
      ["ai", "owner"],
      ["in", "customer"],
      ["j2", null],
      ["e", null],
    ]);
  });
});
