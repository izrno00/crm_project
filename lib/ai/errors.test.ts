import { describe, expect, it } from "vitest";
import { AI_REFUSED, AiGenerationError, describeAiError, formatAiError } from "@/lib/ai/errors";
import { en } from "@/lib/strings/en";

const t = en.inquiries.detail.timeline.ai.errors;

describe("formatAiError", () => {
  it("stores the code, status and detail", () => {
    expect(formatAiError({ code: "rate_limited", status: 429, detail: "rate_limit_error" })).toBe(
      "rate_limited (429): rate_limit_error",
    );
    expect(formatAiError({ code: "timeout", detail: "the request timed out" })).toBe("timeout: the request timed out");
  });

  it("caps the stored text", () => {
    expect(formatAiError({ code: "api_error", detail: "x".repeat(5000) })).toHaveLength(2000);
  });
});

describe("AiGenerationError", () => {
  it("carries its code and status, and its message is the stored form", () => {
    const error = new AiGenerationError("overloaded", "overloaded_error", 529);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe("overloaded");
    expect(error.status).toBe(529);
    expect(error.message).toBe("overloaded (529): overloaded_error");
  });
});

describe("describeAiError", () => {
  const of = (error: AiGenerationError) => describeAiError(error.message);

  it("explains each kind of failure", () => {
    expect(of(new AiGenerationError("rate_limited", "x", 429))).toBe(t.busy);
    expect(of(new AiGenerationError("overloaded", "x", 529))).toBe(t.busy);
    expect(of(new AiGenerationError("timeout", "x"))).toBe(t.unavailable);
    expect(of(new AiGenerationError("max_tokens", "x"))).toBe(t.tooLong);
    expect(of(new AiGenerationError("invalid_output", "x"))).toBe(t.invalidOutput);
    expect(of(new AiGenerationError("not_configured", "ANTHROPIC_API_KEY is not set."))).toBe(t.config);
  });

  it("sends key and billing problems to the administrator", () => {
    expect(of(new AiGenerationError("api_error", "authentication_error", 401))).toBe(t.config);
    expect(of(new AiGenerationError("api_error", "permission_error", 403))).toBe(t.config);
    expect(
      of(new AiGenerationError("api_error", "invalid_request_error, Your credit balance is too low", 400)),
    ).toBe(t.config);
  });

  it("treats server and connection errors as temporary", () => {
    expect(of(new AiGenerationError("api_error", "api_error", 500))).toBe(t.unavailable);
    expect(of(new AiGenerationError("api_error", "the API could not be reached"))).toBe(t.unavailable);
  });

  it("explains a refusal", () => {
    expect(describeAiError(AI_REFUSED)).toBe(t.refused);
  });

  it("falls back to a general reason", () => {
    expect(describeAiError(null)).toBe(t.general);
    expect(describeAiError("Something odd happened")).toBe(t.general);
    expect(of(new AiGenerationError("api_error", "invalid_request_error", 400))).toBe(t.general);
  });
});
