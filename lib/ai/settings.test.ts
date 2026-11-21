import { describe, expect, it } from "vitest";
import {
  AI_FOLLOW_UP_COUNTS,
  AI_REPLY_DELAYS,
  AI_REQUIRED_FIELDS,
  aiBusinessInfoFromRow,
  missingRequiredFields,
} from "@/lib/ai/settings";

const filled = { about: "About", services: "Services", prices: "Prices", workingHours: "Mon–Fri" };

describe("AI settings constants", () => {
  it("match the database checks (DB.md §5.12)", () => {
    expect(AI_REPLY_DELAYS).toEqual([5, 15, 30, 60, 120, 240]);
    expect(AI_FOLLOW_UP_COUNTS).toEqual([0, 1, 2]);
    expect(AI_REQUIRED_FIELDS).toEqual(["about", "services", "prices", "workingHours"]);
  });
});

describe("missingRequiredFields", () => {
  it("is empty when every required field is filled", () => {
    expect(missingRequiredFields(filled)).toEqual([]);
  });

  it("counts blank and whitespace-only fields as missing, in form order", () => {
    expect(missingRequiredFields({ ...filled, workingHours: " \n\t", about: "" })).toEqual(["about", "workingHours"]);
  });
});

describe("aiBusinessInfoFromRow", () => {
  it("maps the database columns", () => {
    expect(
      aiBusinessInfoFromRow({
        about: "a",
        services: "s",
        prices: "p",
        working_hours: "w",
        location: "l",
        contact: "c",
        faq: "f",
        extra_instructions: "e",
      }),
    ).toEqual({
      about: "a",
      services: "s",
      prices: "p",
      workingHours: "w",
      location: "l",
      contact: "c",
      faq: "f",
      extraInstructions: "e",
    });
  });
});
