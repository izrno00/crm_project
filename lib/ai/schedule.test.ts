import { describe, expect, it } from "vitest";
import {
  MAX_AI_ATTEMPTS,
  aiDailyLimit,
  planClaimedJob,
  preCheck,
  retryDelayMinutes,
  type PreCheckFacts,
} from "@/lib/ai/schedule";

describe("retryDelayMinutes", () => {
  it("waits 1, 4 and 10 minutes after attempts 1 to 3", () => {
    expect([1, 2, 3].map(retryDelayMinutes)).toEqual([1, 4, 10]);
  });

  it("gives up after the 4th attempt (about 15 minutes in all)", () => {
    expect(MAX_AI_ATTEMPTS).toBe(4);
    expect(retryDelayMinutes(4)).toBeNull();
    expect(retryDelayMinutes(5)).toBeNull();
  });

  it("gives up on nonsense counts", () => {
    expect(retryDelayMinutes(0)).toBeNull();
    expect(retryDelayMinutes(-1)).toBeNull();
    expect(retryDelayMinutes(1.5)).toBeNull();
  });
});

describe("aiDailyLimit", () => {
  it("defaults to 100", () => {
    expect(aiDailyLimit(undefined)).toBe(100);
    expect(aiDailyLimit("")).toBe(100);
    expect(aiDailyLimit("abc")).toBe(100);
    expect(aiDailyLimit("0")).toBe(100);
    expect(aiDailyLimit("-3")).toBe(100);
    expect(aiDailyLimit("2.5")).toBe(100);
  });

  it("uses a positive whole number", () => {
    expect(aiDailyLimit("1")).toBe(1);
    expect(aiDailyLimit(" 250 ")).toBe(250);
  });
});

describe("preCheck", () => {
  const ok: PreCheckFacts = {
    kind: "reply",
    businessStatus: "active",
    aiEnabled: true,
    followUpCount: 1,
    archived: false,
    aiMessagesLast24h: 0,
    dailyLimit: 100,
  };

  it("lets a job go ahead when everything is in order", () => {
    expect(preCheck(ok)).toBe("continue");
    expect(preCheck({ ...ok, kind: "follow_up_1" })).toBe("continue");
    expect(preCheck({ ...ok, kind: "follow_up_2", followUpCount: 2 })).toBe("continue");
  });

  it("cancels for a suspended business (PRD SUS-5)", () => {
    expect(preCheck({ ...ok, businessStatus: "suspended" })).toEqual({ cancel: "business_suspended" });
    expect(preCheck({ ...ok, businessStatus: "pending" })).toEqual({ cancel: "business_suspended" });
  });

  it("cancels when AI is off, or the inquiry is archived", () => {
    expect(preCheck({ ...ok, aiEnabled: false })).toEqual({ cancel: "ai_turned_off" });
    expect(preCheck({ ...ok, archived: true })).toEqual({ cancel: "archived" });
  });

  it("cancels a follow-up above the current follow-up count (PRD AI-13), never the reply", () => {
    expect(preCheck({ ...ok, kind: "follow_up_1", followUpCount: 0 })).toEqual({ cancel: "follow_ups_reduced" });
    expect(preCheck({ ...ok, kind: "follow_up_2", followUpCount: 1 })).toEqual({ cancel: "follow_ups_reduced" });
    expect(preCheck({ ...ok, kind: "reply", followUpCount: 0 })).toBe("continue");
  });

  it("skips at the daily limit (PRD AI-25)", () => {
    expect(preCheck({ ...ok, aiMessagesLast24h: 99 })).toBe("continue");
    expect(preCheck({ ...ok, aiMessagesLast24h: 100 })).toEqual({ skip: "daily_limit" });
    expect(preCheck({ ...ok, aiMessagesLast24h: 1, dailyLimit: 1 })).toEqual({ skip: "daily_limit" });
  });

  it("checks in the order of Tech.md §18.4", () => {
    const everything: PreCheckFacts = {
      kind: "follow_up_2",
      businessStatus: "suspended",
      aiEnabled: false,
      followUpCount: 0,
      archived: true,
      aiMessagesLast24h: 500,
      dailyLimit: 1,
    };
    expect(preCheck(everything)).toEqual({ cancel: "business_suspended" });
    expect(preCheck({ ...everything, businessStatus: "active" })).toEqual({ cancel: "ai_turned_off" });
    expect(preCheck({ ...everything, businessStatus: "active", aiEnabled: true })).toEqual({ cancel: "archived" });
    expect(preCheck({ ...everything, businessStatus: "active", aiEnabled: true, archived: false })).toEqual({
      cancel: "follow_ups_reduced",
    });
    expect(
      preCheck({ ...everything, businessStatus: "active", aiEnabled: true, archived: false, followUpCount: 2 }),
    ).toEqual({ skip: "daily_limit" });
  });
});

describe("planClaimedJob", () => {
  const plan = (
    jobStatus: "running" | "sending",
    messageStatus: "sending" | "sent" | "failed" | null,
    attemptCount = 2,
  ) => planClaimedJob({ jobStatus, messageStatus, attemptCount });

  it("takes the normal path for a running job without a message, or with a failed one", () => {
    expect(plan("running", null, 1)).toBe("normal");
    expect(plan("running", "failed")).toBe("normal");
  });

  it("restarts a job reclaimed in 'sending' when nothing is in flight", () => {
    // The runner stopped before saving the message, or after a failure was recorded.
    expect(plan("sending", null)).toBe("restart");
    expect(plan("sending", "failed")).toBe("restart");
  });

  it("resends a message stuck in 'sending', whatever the job's status", () => {
    expect(plan("sending", "sending")).toBe("resend");
    expect(plan("running", "sending")).toBe("resend");
    expect(plan("sending", "sending", MAX_AI_ATTEMPTS)).toBe("resend");
  });

  it("gives up on a stuck message once the attempts are used up", () => {
    expect(plan("sending", "sending", MAX_AI_ATTEMPTS + 1)).toBe("give_up");
    expect(plan("running", "sending", MAX_AI_ATTEMPTS + 1)).toBe("give_up");
  });

  it("only closes the job when its message is already sent", () => {
    expect(plan("running", "sent")).toBe("finish_sent");
    expect(plan("sending", "sent", MAX_AI_ATTEMPTS + 1)).toBe("finish_sent");
  });
});
