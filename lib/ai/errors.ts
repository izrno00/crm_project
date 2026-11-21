import { en } from "@/lib/strings/en";

// Errors while writing an AI message (PRD AI-24, Tech.md §18.4–§18.5). The raw error is stored in
// `ai_jobs.error_message` for support, as "{code} ({status}): {detail}", like provider errors in
// lib/email/send-errors.ts. It never contains customer text or AI text. The owner only ever sees
// the short, plain-language reason from `describeAiError`.

const t = en.inquiries.detail.timeline.ai.errors;

export const AI_ERROR_CODES = [
  "api_error",
  "rate_limited",
  "overloaded",
  "timeout",
  "max_tokens",
  "invalid_output",
  "not_configured",
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

/** The raw error as stored in `ai_jobs.error_message`. */
export function formatAiError(error: { code: string; status?: number | null; detail: string }): string {
  const status = error.status ? ` (${error.status})` : "";
  return `${error.code}${status}: ${error.detail}`.slice(0, 2000);
}

/** A failed attempt to write an AI message. `message` is safe to store and log. */
export class AiGenerationError extends Error {
  readonly code: AiErrorCode;
  readonly status: number | null;

  constructor(code: AiErrorCode, detail: string, status: number | null = null) {
    super(formatAiError({ code, status, detail }));
    this.name = "AiGenerationError";
    this.code = code;
    this.status = status;
  }
}

/** The code `describeAiError` understands for a refusal (the model declined to write). */
export const AI_REFUSED = "refused";

const STORED = /^([a-z_]+)(?: \((\d+)\))?(?:: ([\s\S]*))?$/;

/** The plain-language reason for a stored AI error (or `AI_REFUSED`). */
export function describeAiError(raw: string | null): string {
  if (!raw) return t.general;
  const match = raw.match(STORED);
  if (!match) return t.general;

  const code = match[1];
  const status = match[2] ? Number(match[2]) : null;
  const detail = (match[3] ?? "").toLowerCase();

  switch (code) {
    case AI_REFUSED:
      return t.refused;
    case "not_configured":
      return t.config;
    case "rate_limited":
    case "overloaded":
      return t.busy;
    case "timeout":
      return t.unavailable;
    case "max_tokens":
      return t.tooLong;
    case "invalid_output":
      return t.invalidOutput;
    case "api_error":
      // A wrong or revoked key, or an account without credit, needs the administrator.
      if (status === 401 || status === 402 || status === 403 || detail.includes("credit balance")) {
        return t.config;
      }
      if (status === null || status >= 500) return t.unavailable;
      return t.general;
  }
  return t.general;
}
