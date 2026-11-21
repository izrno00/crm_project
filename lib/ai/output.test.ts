import { describe, expect, it } from "vitest";
import {
  AI_BODY_MAX_LENGTH,
  AI_OUTPUT_JSON_SCHEMA,
  AI_REASON_MAX_LENGTH,
  parseAiOutput,
} from "@/lib/ai/output";

const json = (value: unknown) => JSON.stringify(value);

describe("AI_OUTPUT_JSON_SCHEMA", () => {
  it("requires every field and allows nothing else", () => {
    expect(AI_OUTPUT_JSON_SCHEMA.required).toEqual(["decision", "reason", "body"]);
    expect(AI_OUTPUT_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(AI_OUTPUT_JSON_SCHEMA.properties.decision.enum).toEqual(["reply", "skip"]);
  });

  it("uses no keywords structured outputs reject", () => {
    expect(JSON.stringify(AI_OUTPUT_JSON_SCHEMA)).not.toMatch(/maxLength|minLength|minimum|maximum/);
  });
});

describe("parseAiOutput", () => {
  it("accepts a reply and trims its body", () => {
    expect(parseAiOutput(json({ decision: "reply", reason: "", body: "  Hello Ana,\n\nThanks!  " }))).toEqual({
      ok: true,
      value: { decision: "reply", body: "Hello Ana,\n\nThanks!" },
    });
  });

  it("accepts a skip with its reason", () => {
    expect(parseAiOutput(json({ decision: "skip", reason: "Looks like spam.", body: "" }))).toEqual({
      ok: true,
      value: { decision: "skip", reason: "Looks like spam." },
    });
  });

  it("rejects a reply without a body and a skip without a reason", () => {
    expect(parseAiOutput(json({ decision: "reply", reason: "", body: "   " }))).toMatchObject({ ok: false });
    expect(parseAiOutput(json({ decision: "skip", reason: " ", body: "" }))).toMatchObject({ ok: false });
  });

  it("enforces the length limits", () => {
    const longBody = "x".repeat(AI_BODY_MAX_LENGTH + 1);
    const longReason = "x".repeat(AI_REASON_MAX_LENGTH + 1);
    expect(parseAiOutput(json({ decision: "reply", reason: "", body: longBody }))).toMatchObject({ ok: false });
    expect(parseAiOutput(json({ decision: "skip", reason: longReason, body: "" }))).toMatchObject({ ok: false });
    expect(parseAiOutput(json({ decision: "reply", reason: "", body: "x".repeat(AI_BODY_MAX_LENGTH) }))).toMatchObject({
      ok: true,
    });
  });

  it("rejects invalid JSON, unknown decisions and missing fields", () => {
    expect(parseAiOutput("not json")).toEqual({ ok: false, problem: "the output is not valid JSON" });
    expect(parseAiOutput(json({ decision: "maybe", reason: "", body: "x" }))).toMatchObject({ ok: false });
    expect(parseAiOutput(json({ decision: "reply" }))).toMatchObject({ ok: false });
  });

  it("never puts the text itself in the problem", () => {
    const secret = "Customer secret text";
    const result = parseAiOutput(json({ decision: "reply", reason: "", body: secret.repeat(400) }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem).not.toContain("secret");
  });
});
