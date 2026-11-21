import { en } from "@/lib/strings/en";

// Date and time formatting. All times are shown in the business timezone (PRD SET-2).

const t = en.time;
const LOCALE = "en-GB";

// A bad timezone name makes Intl throw; fall back to UTC instead of breaking the page.
function formatter(options: Intl.DateTimeFormatOptions, timeZone: string) {
  try {
    return new Intl.DateTimeFormat(LOCALE, { ...options, timeZone });
  } catch {
    return new Intl.DateTimeFormat(LOCALE, { ...options, timeZone: "UTC" });
  }
}

/** Up to two capital letters for an avatar: "Marko Kovač" → "MK", "jane@acme.com" → "JA". */
export function initialsOf(name: string): string {
  return name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

/** "7 Nov 2026, 14:05" in the given timezone. */
export function formatDateTime(value: string | Date, timeZone: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return formatter(
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    },
    timeZone,
  ).format(date);
}

/**
 * "7 Nov" for a calendar day written as "YYYY-MM-DD" (the activity chart's days are already
 * in the business timezone, so no timezone conversion happens here).
 */
export function formatDay(day: string): string {
  return formatter({ day: "numeric", month: "short" }, "UTC").format(new Date(`${day}T00:00:00Z`));
}

/** "Mon" for a calendar day written as "YYYY-MM-DD" (no timezone conversion, like formatDay). */
export function formatWeekday(day: string): string {
  return formatter({ weekday: "short" }, "UTC").format(new Date(`${day}T00:00:00Z`));
}

/**
 * "7 Nov, 14:32" in the given timezone, with the year ("7 Nov 2025, 14:32") only when it is not
 * the current year there. `now` is passed in so callers control time.
 */
export function formatReceived(value: string | Date, timeZone: string, now: number): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const yearOf = (d: Date) => formatter({ year: "numeric" }, timeZone).format(d);
  const sameYear = yearOf(date) === yearOf(new Date(now));
  return formatter(
    {
      day: "numeric",
      month: "short",
      ...(sameYear ? {} : { year: "numeric" }),
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    },
    timeZone,
  ).format(date);
}

/** "09:24" in the given timezone (24-hour clock). */
export function formatTime(value: string | Date, timeZone: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return formatter({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, timeZone).format(date);
}

/** The calendar day of a moment in the given timezone, as "YYYY-MM-DD". */
export function calendarDay(value: string | Date | number, timeZone: string): string {
  const date = value instanceof Date ? value : new Date(value);
  const parts = formatter({ year: "numeric", month: "2-digit", day: "2-digit" }, timeZone).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** The "YYYY-MM-DD" day before the given one (pure calendar arithmetic, no timezone). */
function previousDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * The label of a day chip in the conversation (PRD DET-4a): "Today", "Yesterday", else "7 Nov",
 * with the year ("7 Nov 2025") only when it is not the current year. All in the business timezone;
 * `now` is passed in so callers control time.
 */
export function formatDayLabel(value: string | Date, timeZone: string, now: number): string {
  const day = calendarDay(value, timeZone);
  const today = calendarDay(now, timeZone);
  if (day === today) return t.today;
  if (day === previousDay(today)) return t.yesterday;
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return formatter(
    { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) },
    "UTC",
  ).format(new Date(`${day}T00:00:00Z`));
}

/**
 * When a scheduled AI message goes out (PRD DET-4g): "14:30" when that is today in the business
 * timezone, else the short weekday and the time, "Mon 14:30" (also for tomorrow). AI messages are
 * due at most a few days ahead, so the weekday is enough. `now` is passed in so callers control time.
 */
export function formatScheduledAt(value: string | Date, timeZone: string, now: number): string {
  const time = formatTime(value, timeZone);
  const day = calendarDay(value, timeZone);
  return day === calendarDay(now, timeZone) ? time : `${formatWeekday(day)} ${time}`;
}

/** "12 minutes", "5 hours" (up to 48 hours), then "3 days". `now` is passed in so callers control time. */
export function formatAge(from: string | Date, now: number): string {
  const then = typeof from === "string" ? new Date(from).getTime() : from.getTime();
  const minutes = Math.floor(Math.max(0, now - then) / 60_000);
  if (minutes < 1) return t.justNow;
  if (minutes < 60) return t.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return t.hours(hours);
  return t.days(Math.floor(hours / 24));
}

/** "just now" or "3 hours ago". */
export function formatAgo(from: string | Date, now: number): string {
  const age = formatAge(from, now);
  return age === t.justNow ? age : t.ago(age);
}
