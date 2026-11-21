import { timingSafeEqual } from "node:crypto";

// The AI runner route's authorisation (Tech.md §14): only `Authorization: Bearer {CRON_SECRET}`.
// Compared in constant time; the lengths are compared first because `timingSafeEqual` needs equal
// lengths (the length of the secret is not a secret).

export function isAuthorizedCronRequest(header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  const given = Buffer.from(header, "utf8");
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  if (given.length !== expected.length) return false;
  return timingSafeEqual(given, expected);
}
