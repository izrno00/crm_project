import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { AiGenerationError } from "@/lib/ai/errors";

// The Anthropic client for AI replies (Tech.md §18.5). Only this module reads ANTHROPIC_API_KEY.

let anthropic: Anthropic | null = null;

/**
 * Created lazily so a missing key fails when an AI message is written, not at build time.
 *
 * A claimed job's lease is 5 minutes (DB.md §7.2), so one request may take at most 2 minutes and
 * is retried once by the SDK (on a connection error, 408, 409, 429 or 5xx). Longer outages are
 * retried by the runner over about 15 minutes (Tech.md §18.4).
 */
export function getAnthropic(): Anthropic {
  if (!anthropic) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new AiGenerationError("not_configured", "ANTHROPIC_API_KEY is not set. Add it to .env.local.");
    }
    anthropic = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 });
  }
  return anthropic;
}
