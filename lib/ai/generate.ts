import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getAnthropic } from "@/lib/ai/client";
import { AiGenerationError } from "@/lib/ai/errors";
import { AI_OUTPUT_JSON_SCHEMA, parseAiOutput } from "@/lib/ai/output";
import {
  buildSystemPrompt,
  buildUserMessage,
  type AiInquiry,
  type AiSentMessage,
  type AiTask,
} from "@/lib/ai/prompt";
import type { AiBusinessInfo } from "@/lib/ai/settings";

// Writes an AI reply or follow-up with Claude (Tech.md §18.5). Used by the runner (§18.4) and the
// "Try it" preview (§18.2). It writes nothing to the database and sends nothing.

export const AI_MODEL = "claude-opus-5-5";
/** Set explicitly (the model's default is also "medium"); tune with real samples. */
export const AI_EFFORT = "medium";
export const AI_MAX_TOKENS = 16_000;
/** On a refusal the API re-runs the request on Anthropic's recommended fallback model. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export type AiOutcome =
  | { kind: "reply"; body: string }
  | { kind: "skip"; reason: string }
  /** The model (and its fallback) declined to write: skip with `ai_refused`. */
  | { kind: "refused" };

export type GenerateAiMessageInput = {
  businessName: string;
  /** The business timezone (IANA name), for the current time the AI sees. */
  timeZone: string;
  info: AiBusinessInfo;
  task: AiTask;
  inquiry: AiInquiry;
  /** For follow-ups: the messages the business has sent so far, oldest first. */
  sentMessages: readonly AiSentMessage[];
  now: Date;
  /** Ids for the logs (never text). */
  logIds?: { jobId?: string; inquiryId?: string; businessId?: string };
};

/**
 * Asks Claude for the message. Returns the text, the AI's decision to skip, or a refusal. Throws
 * an `AiGenerationError` when the API fails, the output was cut off, or the output is invalid.
 */
export async function generateAiMessage(input: GenerateAiMessageInput): Promise<AiOutcome> {
  const system = buildSystemPrompt({ businessName: input.businessName, info: input.info });
  const user = buildUserMessage({
    task: input.task,
    now: input.now,
    timeZone: input.timeZone,
    inquiry: input.inquiry,
    sentMessages: input.sentMessages,
  });
  const log = { ...input.logIds, task: input.task.kind === "reply" ? "reply" : `follow_up_${input.task.number}` };

  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await getAnthropic().beta.messages.create({
      model: AI_MODEL,
      max_tokens: AI_MAX_TOKENS,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: {
        effort: AI_EFFORT,
        format: { type: "json_schema", schema: AI_OUTPUT_JSON_SCHEMA },
      },
      // The system prompt is the same for every message of a business, so it is cached.
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    });
  } catch (error) {
    const failure = toAiGenerationError(error);
    console.error("[ai] request failed", { ...log, code: failure.code, status: failure.status });
    throw failure;
  }

  const fallback = response.content.some((block) => block.type === "fallback");
  const usage = {
    input: response.usage.input_tokens,
    output: response.usage.output_tokens,
    cacheRead: response.usage.cache_read_input_tokens,
    cacheWrite: response.usage.cache_creation_input_tokens,
  };
  const meta = { ...log, stopReason: response.stop_reason, model: response.model, fallback, usage };

  // Check why it stopped before reading the output: after a refusal or a cut-off, the output may
  // not match the schema.
  switch (response.stop_reason) {
    case "refusal":
      console.info("[ai] refused", { ...meta, category: response.stop_details?.category ?? null });
      return { kind: "refused" };
    case "max_tokens":
    case "model_context_window_exceeded":
      console.error("[ai] output cut off", meta);
      throw new AiGenerationError("max_tokens", `the output was cut off (${response.stop_reason})`);
    case "end_turn":
    case "stop_sequence":
      break;
    default:
      console.error("[ai] unexpected stop reason", meta);
      throw new AiGenerationError("invalid_output", `unexpected stop reason ${response.stop_reason ?? "none"}`);
  }

  // A fallback block marks where another model took over; only the text after the last one counts.
  let text = "";
  for (const block of response.content) {
    if (block.type === "fallback") text = "";
    else if (block.type === "text") text += block.text;
  }

  const parsed = parseAiOutput(text);
  if (!parsed.ok) {
    console.error("[ai] invalid output", meta);
    throw new AiGenerationError("invalid_output", parsed.problem);
  }

  console.info("[ai] written", { ...meta, decision: parsed.value.decision });
  return parsed.value.decision === "reply"
    ? { kind: "reply", body: parsed.value.body }
    : { kind: "skip", reason: parsed.value.reason };
}

/**
 * An SDK error as an `AiGenerationError`. Only the status, the API's error type and message, and
 * the request id are kept: the API's error text never contains the prompt.
 */
function toAiGenerationError(error: unknown): AiGenerationError {
  if (error instanceof AiGenerationError) return error;

  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new AiGenerationError("timeout", "the request timed out");
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new AiGenerationError("api_error", "the API could not be reached");
  }
  if (error instanceof Anthropic.APIError) {
    const detail =
      [error.type, error.apiMessage, error.requestID && `request ${error.requestID}`].filter(Boolean).join(", ") ||
      "no details";
    const status = typeof error.status === "number" ? error.status : null;
    if (error instanceof Anthropic.RateLimitError) return new AiGenerationError("rate_limited", detail, status);
    if (error instanceof Anthropic.OverloadedError) return new AiGenerationError("overloaded", detail, status);
    if (error instanceof Anthropic.RequestTimeoutError || error instanceof Anthropic.GatewayTimeoutError) {
      return new AiGenerationError("timeout", detail, status);
    }
    return new AiGenerationError("api_error", detail, status);
  }

  const name = error instanceof Error ? error.name : typeof error;
  return new AiGenerationError("api_error", `unexpected ${name}`);
}
