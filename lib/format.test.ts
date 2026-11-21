import { describe, expect, it } from "vitest";
import {
  calendarDay,
  formatDayLabel,
  formatTime,
  formatAge,
  formatAgo,
  formatDateTime,
  formatDay,
  formatWeekday,
  formatReceived,
  formatScheduledAt,
  initialsOf,
} from "@/lib/format";

const MIN = 60_000;
const HOUR = 60 * MIN;
const now = Date.parse("2026-11-07T12:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();

describe("initialsOf", () => {
  it("uses the first letters of the first two words", () => {
    expect(initialsOf("Marko Kovač")).toBe("MK");
    expect(initialsOf("marko ivan kovač")).toBe("MI");
  });

  it("works for a single word and for an email address", () => {
    expect(initialsOf("Cher")).toBe("C");
    expect(initialsOf("jane@acme.com")).toBe("JA");
  });

  it("returns nothing for an empty name", () => {
    expect(initialsOf("")).toBe("");
    expect(initialsOf("  ")).toBe("");
  });
});

describe("formatDateTime", () => {
  it("shows the time in the business timezone", () => {
    // 23:30 UTC is already the next day, 00:30, in Zagreb (UTC+1 in November).
    expect(formatDateTime("2026-11-07T23:30:00Z", "Europe/Zagreb")).toBe("8 Nov 2026, 00:30");
    expect(formatDateTime("2026-11-07T23:30:00Z", "UTC")).toBe("7 Nov 2026, 23:30");
  });

  it("falls back to UTC for an invalid timezone instead of throwing", () => {
    expect(formatDateTime("2026-11-07T12:00:00Z", "Not/AZone")).toBe("7 Nov 2026, 12:00");
  });
});

describe("formatDay", () => {
  it("formats a calendar day without shifting it", () => {
    expect(formatDay("2026-10-09")).toBe("9 Oct");
    expect(formatDay("2026-01-01")).toBe("1 Jan");
  });
});

describe("formatWeekday", () => {
  it("gives the short weekday of a calendar day without shifting it", () => {
    expect(formatWeekday("2026-11-16")).toBe("Mon");
    expect(formatWeekday("2026-11-22")).toBe("Sun");
  });
});

describe("formatReceived", () => {
  it("leaves the year out for the current year, in the business timezone", () => {
    // 13:32 UTC is 14:32 in Zagreb (UTC+1 in November).
    expect(formatReceived("2026-11-07T13:32:00Z", "Europe/Zagreb", now)).toBe("7 Nov, 14:32");
  });

  it("adds the year for other years", () => {
    expect(formatReceived("2025-03-02T10:05:00Z", "UTC", now)).toBe("2 Mar 2025, 10:05");
  });

  it("decides the year in the business timezone", () => {
    // 23:30 UTC on 31 Dec 2025 is already 1 Jan 2026 in Zagreb, so no year is shown there.
    expect(formatReceived("2025-12-31T23:30:00Z", "Europe/Zagreb", now)).toBe("1 Jan, 00:30");
    expect(formatReceived("2025-12-31T23:30:00Z", "UTC", now)).toBe("31 Dec 2025, 23:30");
  });

  it("falls back to UTC for an invalid timezone instead of throwing", () => {
    expect(formatReceived("2026-11-07T12:00:00Z", "Not/AZone", now)).toBe("7 Nov, 12:00");
  });
});

describe("formatAge", () => {
  it("handles under a minute", () => {
    expect(formatAge(ago(30_000), now)).toBe("just now");
    expect(formatAge(ago(-5_000), now)).toBe("just now"); // clock skew: a time slightly in the future
  });

  it("uses minutes, then hours up to 48 hours, then days", () => {
    expect(formatAge(ago(MIN), now)).toBe("1 minute");
    expect(formatAge(ago(5 * MIN), now)).toBe("5 minutes");
    expect(formatAge(ago(HOUR), now)).toBe("1 hour");
    expect(formatAge(ago(47 * HOUR), now)).toBe("47 hours");
    expect(formatAge(ago(48 * HOUR), now)).toBe("2 days");
    expect(formatAge(ago(75 * HOUR), now)).toBe("3 days");
  });
});

describe("formatAgo", () => {
  it('adds "ago" except for "just now"', () => {
    expect(formatAgo(ago(10_000), now)).toBe("just now");
    expect(formatAgo(ago(3 * HOUR), now)).toBe("3 hours ago");
  });
});

describe("formatTime", () => {
  it("formats a 24-hour time in the business timezone", () => {
    expect(formatTime("2026-11-07T08:24:00Z", "Europe/Zagreb")).toBe("09:24");
    expect(formatTime("2026-11-07T21:05:00Z", "UTC")).toBe("21:05");
  });
});

describe("calendarDay", () => {
  it("gives the day in the business timezone", () => {
    expect(calendarDay("2026-11-07T23:30:00Z", "Europe/Zagreb")).toBe("2026-11-08");
    expect(calendarDay("2026-11-07T23:30:00Z", "UTC")).toBe("2026-11-07");
  });

  it("falls back to UTC for an unknown timezone", () => {
    expect(calendarDay("2026-11-07T23:30:00Z", "Not/AZone")).toBe("2026-11-07");
  });
});

describe("formatDayLabel", () => {
  const tz = "Europe/Zagreb";
  // now = 2026-11-07 13:00 in Zagreb.

  it("says Today and Yesterday in the business timezone", () => {
    expect(formatDayLabel("2026-11-07T00:30:00Z", tz, now)).toBe("Today");
    // 23:30 UTC on the 6th is already the 7th in Zagreb.
    expect(formatDayLabel("2026-11-06T23:30:00Z", tz, now)).toBe("Today");
    expect(formatDayLabel("2026-11-06T10:00:00Z", tz, now)).toBe("Yesterday");
  });

  it("shows the date, with the year only for another year", () => {
    expect(formatDayLabel("2026-11-02T10:00:00Z", tz, now)).toBe("2 Nov");
    expect(formatDayLabel("2025-12-31T10:00:00Z", tz, now)).toBe("31 Dec 2025");
  });

  it("handles Yesterday across a month boundary", () => {
    const first = Date.parse("2026-12-01T10:00:00Z");
    expect(formatDayLabel("2026-11-30T10:00:00Z", tz, first)).toBe("Yesterday");
  });
});

describe("formatScheduledAt", () => {
  const tz = "Europe/Zagreb";
  // Saturday 21 Nov 2026, 12:00 in Zagreb (UTC+1).
  const now = Date.parse("2026-11-21T11:00:00Z");

  it("shows only the time when it is today in the business timezone", () => {
    expect(formatScheduledAt("2026-11-21T13:30:00Z", tz, now)).toBe("14:30");
  });

  it("shows the weekday and time for tomorrow and later", () => {
    expect(formatScheduledAt("2026-11-22T13:30:00Z", tz, now)).toBe("Sun 14:30");
    expect(formatScheduledAt("2026-11-23T08:05:00Z", tz, now)).toBe("Mon 09:05");
  });

  it("uses the business timezone's day, not UTC's", () => {
    // 23:30 UTC on the 21st is 00:30 on Sunday the 22nd in Zagreb.
    expect(formatScheduledAt("2026-11-21T23:30:00Z", tz, now)).toBe("Sun 00:30");
  });
});
