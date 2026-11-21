import { z } from "zod";

// The AI's structured answer (Tech.md §18.5). The API is asked for this shape with a JSON schema,
// and the answer is validated again here, because the schema the API enforces cannot carry length
// limits and a blank text must never be emailed.

/** The longest skip reason the owner sees (DB.md §5.13, `ai_jobs.skip_reason`). */
export const AI_REASON_MAX_LENGTH = 300;

/** The longest email text the AI may write. */
export const AI_BODY_MAX_LENGTH = 4000;

export const aiOutputSchema = z.object({
  decision: z.enum(["reply", "skip"]),
  reason: z.string().trim().max(AI_REASON_MAX_LENGTH),
  body: z.string().trim().max(AI_BODY_MAX_LENGTH),
});

/**
 * The JSON schema sent as `output_config.format`. Structured outputs do not support `maxLength`,
 * so the limits are stated in the descriptions and checked by `aiOutputSchema`.
 */
export const AI_OUTPUT_JSON_SCHEMA = {
  type: "object",
  properties: {
    decision: {
      type: "string",
      enum: ["reply", "skip"],
      description: '"reply" to send the email text in "body", or "skip" to send nothing.',
    },
    reason: {
      type: "string",
      description: `For "skip": one short sentence in English for the business owner saying why, at most ${AI_REASON_MAX_LENGTH} characters. Empty for "reply".`,
    },
    body: {
      type: "string",
      description: `For "reply": the plain-text email to the customer, at most ${AI_BODY_MAX_LENGTH} characters. Empty for "skip".`,
    },
  },
  required: ["decision", "reason", "body"],
  additionalProperties: false,
} as const;

export type AiDecision = { decision: "reply"; body: string } | { decision: "skip"; reason: string };

/**
 * The result of parsing. `problem` describes what was wrong with field names and codes only,
 * never the text itself, so it is safe to store and log.
 */
export type AiParseResult = { ok: true; value: AiDecision } | { ok: false; problem: string };

/** Parses the AI's JSON text and checks it: a reply needs a body, a skip needs a reason. */
export function parseAiOutput(text: string): AiParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, problem: "the output is not valid JSON" };
  }

  const parsed = aiOutputSchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "output"} ${issue.code}`);
    return { ok: false, problem: `the output does not match the schema (${issues.join(", ")})` };
  }

  const { decision, reason, body } = parsed.data;
  if (decision === "reply") {
    return body ? { ok: true, value: { decision, body } } : { ok: false, problem: "a reply has an empty body" };
  }
  return reason ? { ok: true, value: { decision, reason } } : { ok: false, problem: "a skip has an empty reason" };
}
