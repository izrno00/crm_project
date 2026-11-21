import type { Tables } from "@/lib/database.types";

// AI replies settings (PRD AI-1 to AI-5, DB.md §5.12). Pure, so the settings form, its zod schema,
// the "Try it" preview and the runner share one definition of the allowed values.

/** The reply delays an owner can choose, in minutes (PRD AI-4). Matches the database check. */
export const AI_REPLY_DELAYS = [5, 15, 30, 60, 120, 240] as const;
export type AiReplyDelay = (typeof AI_REPLY_DELAYS)[number];

/** How many follow-ups an owner can choose (PRD AI-5). Matches the database check. */
export const AI_FOLLOW_UP_COUNTS = [0, 1, 2] as const;
export type AiFollowUpCount = (typeof AI_FOLLOW_UP_COUNTS)[number];

/** The longest a business information field can be (PRD AI-2). The database check allows 2,000
 *  (DB.md §5.12), so it stays a backstop above this limit. */
export const AI_FIELD_MAX_LENGTH = 1000;

/** The fields that must be filled before AI replies can be turned on (PRD AI-2, AI-3). */
export const AI_REQUIRED_FIELDS = ["about", "services", "prices", "workingHours"] as const;
export type AiRequiredField = (typeof AI_REQUIRED_FIELDS)[number];

export const AI_OPTIONAL_FIELDS = ["location", "contact", "faq", "extraInstructions"] as const;
export type AiOptionalField = (typeof AI_OPTIONAL_FIELDS)[number];

export type AiField = AiRequiredField | AiOptionalField;

/** The business information the AI writes from (PRD AI-2), in the order the form shows it. */
export type AiBusinessInfo = Record<AiField, string>;

/** The required fields that are blank after trimming, in form order. */
export function missingRequiredFields(info: Pick<AiBusinessInfo, AiRequiredField>): AiRequiredField[] {
  return AI_REQUIRED_FIELDS.filter((field) => !info[field]?.trim());
}

type SettingsRow = Pick<
  Tables<"business_ai_settings">,
  "about" | "services" | "prices" | "working_hours" | "location" | "contact" | "faq" | "extra_instructions"
>;

/** The business information from a `business_ai_settings` row. */
export function aiBusinessInfoFromRow(row: SettingsRow): AiBusinessInfo {
  return {
    about: row.about,
    services: row.services,
    prices: row.prices,
    workingHours: row.working_hours,
    location: row.location,
    contact: row.contact,
    faq: row.faq,
    extraInstructions: row.extra_instructions,
  };
}
