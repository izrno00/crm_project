import type { ActivityDay } from "@/lib/queries/dashboard";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The current Monday to Sunday week for the activity chart (DASH-2).
 *
 * `days` are consecutive calendar days in the business timezone, ending today, covering at least
 * the last 7 days (the output of `get_inquiry_activity`). Today is therefore the last entry, so
 * no clock and no timezone maths are needed here. Days after today have no inquiries yet and
 * come back as 0. Returns an empty list when there are no days.
 */
export function currentWeek(days: ActivityDay[]): ActivityDay[] {
  const today = days.at(-1)?.day;
  if (!today) return [];

  const counts = new Map(days.map((d) => [d.day, d.inquiries]));
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const sinceMonday = (new Date(todayMs).getUTCDay() + 6) % 7; // Mon = 0 … Sun = 6
  const mondayMs = todayMs - sinceMonday * DAY_MS;

  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(mondayMs + i * DAY_MS).toISOString().slice(0, 10);
    return { day, inquiries: counts.get(day) ?? 0 };
  });
}
