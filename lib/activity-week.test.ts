import { describe, expect, it } from "vitest";
import { currentWeek } from "./activity-week";

// Consecutive days ending on `last`, newest last, like get_inquiry_activity(p_days => n).
function run(last: string, counts: number[]) {
  const end = Date.parse(`${last}T00:00:00Z`);
  return counts.map((inquiries, i) => ({
    day: new Date(end - (counts.length - 1 - i) * 86_400_000).toISOString().slice(0, 10),
    inquiries,
  }));
}

describe("currentWeek", () => {
  it("returns Monday to Sunday with future days as 0 (2026-11-20 is a Friday)", () => {
    const week = currentWeek(run("2026-11-20", [1, 2, 3, 4, 5, 6, 7]));
    expect(week.map((d) => d.day)).toEqual([
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
    ]);
    // The last 7 days are Nov 14..20, so Mon 16 = 3rd value, Fri 20 = 7th.
    expect(week.map((d) => d.inquiries)).toEqual([3, 4, 5, 6, 7, 0, 0]);
  });

  it("starts the new week on Monday with only today filled in", () => {
    const week = currentWeek(run("2026-11-16", [9, 9, 9, 9, 9, 9, 2]));
    expect(week[0]).toEqual({ day: "2026-11-16", inquiries: 2 });
    expect(week.slice(1).every((d) => d.inquiries === 0)).toBe(true);
  });

  it("covers the whole week on Sunday", () => {
    const week = currentWeek(run("2026-11-22", [1, 2, 3, 4, 5, 6, 7]));
    expect(week.map((d) => d.inquiries)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(week[0].day).toBe("2026-11-16");
    expect(week[6].day).toBe("2026-11-22");
  });

  it("crosses a month boundary", () => {
    // Sunday 2026-11-01: the week began on Monday 2026-10-26.
    const week = currentWeek(run("2026-11-01", [1, 1, 1, 1, 1, 1, 1]));
    expect(week[0].day).toBe("2026-10-26");
    expect(week[6].day).toBe("2026-11-01");
  });

  it("returns nothing when there is no data", () => {
    expect(currentWeek([])).toEqual([]);
  });
});
