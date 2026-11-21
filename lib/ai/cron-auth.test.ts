import { describe, expect, it } from "vitest";
import { isAuthorizedCronRequest } from "@/lib/ai/cron-auth";

describe("isAuthorizedCronRequest", () => {
  const secret = "a".repeat(64);

  it("accepts exactly the bearer secret", () => {
    expect(isAuthorizedCronRequest(`Bearer ${secret}`, secret)).toBe(true);
  });

  it("refuses everything else", () => {
    expect(isAuthorizedCronRequest(null, secret)).toBe(false);
    expect(isAuthorizedCronRequest("", secret)).toBe(false);
    expect(isAuthorizedCronRequest(secret, secret)).toBe(false);
    expect(isAuthorizedCronRequest(`bearer ${secret}`, secret)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${"b".repeat(64)}`, secret)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${secret.slice(1)}`, secret)).toBe(false);
  });

  it("refuses when no secret is configured", () => {
    expect(isAuthorizedCronRequest("Bearer ", "")).toBe(false);
  });
});
