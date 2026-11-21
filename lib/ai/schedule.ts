import type { Database } from "@/lib/database.types";

// The AI runner's pure decisions (Tech.md §18.4): how often a job is retried, and whether a claimed
// job may go ahead. Kept free of I/O so the rules are unit-tested.

type AiJobKind = Database["public"]["Enums"]["ai_job_kind"];
type BusinessStatus = Database["public"]["Enums"]["business_status"];

/** At most 4 attempts per AI message, about 15 minutes in all (PRD AI-24). */
export const MAX_AI_ATTEMPTS = 4;

const RETRY_DELAYS_MINUTES = [1, 4, 10] as const;

/**
 * Minutes until the next attempt after attempt number `attemptCount` failed: 1, 4 and 10 after
 * attempts 1, 2 and 3. `null` once the 4th attempt has failed: the job then fails for good.
 */
export function retryDelayMinutes(attemptCount: number): number | null {
  if (!Number.isInteger(attemptCount) || attemptCount < 1 || attemptCount >= MAX_AI_ATTEMPTS) return null;
  return RETRY_DELAYS_MINUTES[attemptCount - 1] ?? null;
}

/** The AI messages a business may send per 24 hours (PRD AI-25, Tech.md §13.2). Default 100. */
export function aiDailyLimit(value: string | undefined = process.env.AI_DAILY_LIMIT): number {
  const limit = Number(value);
  return value?.trim() && Number.isInteger(limit) && limit > 0 ? limit : 100;
}

export type AiCancelReason = "business_suspended" | "ai_turned_off" | "archived" | "follow_ups_reduced";

export type PreCheckFacts = {
  kind: AiJobKind;
  businessStatus: BusinessStatus;
  aiEnabled: boolean;
  followUpCount: number;
  archived: boolean;
  /** The business's AI messages created in the last 24 hours. */
  aiMessagesLast24h: number;
  dailyLimit: number;
};

export type PreCheck = "continue" | { cancel: AiCancelReason } | { skip: "daily_limit" };

/** The follow-up's number, or 0 for the reply. */
const followUpNumber = (kind: AiJobKind) => (kind === "follow_up_1" ? 1 : kind === "follow_up_2" ? 2 : 0);

/**
 * Whether a claimed job may be written and sent, checked in the order of Tech.md §18.4 step 2:
 * business suspended (PRD SUS-5), AI turned off, inquiry archived, fewer follow-ups wanted now
 * (PRD AI-13), and the daily limit (PRD AI-25).
 */
export function preCheck(facts: PreCheckFacts): PreCheck {
  if (facts.businessStatus !== "active") return { cancel: "business_suspended" };
  if (!facts.aiEnabled) return { cancel: "ai_turned_off" };
  if (facts.archived) return { cancel: "archived" };
  if (followUpNumber(facts.kind) > facts.followUpCount) return { cancel: "follow_ups_reduced" };
  if (facts.aiMessagesLast24h >= facts.dailyLimit) return { skip: "daily_limit" };
  return "continue";
}

type MessageStatus = Database["public"]["Enums"]["message_status"];

/**
 * What the runner does with a claimed job (Tech.md §18.4), from the job's status after the claim
 * and the status of the message already saved for it, if any:
 * - `finish_sent`: the message is already sent, so only the job is closed.
 * - `resend`: the message is stuck in "sending" (an earlier run stopped mid-send). It is past the
 *   point of no return, so it is resent with the same idempotency key and never sent twice.
 * - `give_up`: the same, but the attempts are used up: the job and the message fail with "couldn't
 *   confirm this message was sent".
 * - `restart`: a job reclaimed in "sending" with nothing in flight (no message yet, or one that
 *   failed). Nothing went out, so it goes back to "running" and takes the normal path.
 * - `normal`: pre-checks, then write the text (or retry the failed message) and send.
 */
export type ClaimedJobPlan = "finish_sent" | "resend" | "give_up" | "restart" | "normal";

export function planClaimedJob(facts: {
  jobStatus: "running" | "sending";
  messageStatus: MessageStatus | null;
  attemptCount: number;
}): ClaimedJobPlan {
  if (facts.messageStatus === "sent") return "finish_sent";
  if (facts.messageStatus === "sending") return facts.attemptCount > MAX_AI_ATTEMPTS ? "give_up" : "resend";
  if (facts.jobStatus === "sending") return "restart";
  return "normal";
}
