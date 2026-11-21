"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import {
  AI_FIELD_MAX_LENGTH,
  AI_OPTIONAL_FIELDS,
  AI_REQUIRED_FIELDS,
  missingRequiredFields,
} from "@/lib/ai/settings";
import { requireBusiness } from "@/lib/dal";
import { aiSettingsSchema } from "@/lib/validation";
import { en } from "@/lib/strings/en";
import type { ActionState } from "@/lib/actions/types";

// AI replies actions (PRD §5.13, Tech.md §18.2). Like the other settings actions, each one calls
// the DAL itself and writes with the owner's own client: Row Level Security limits it to their
// business, and the column grants (DB.md §8.3) to the fields an owner may change.

const t = en.settings.ai;

const TEXT_FIELDS = [...AI_REQUIRED_FIELDS, ...AI_OPTIONAL_FIELDS] as const;

// The database refuses to turn AI on (or to clear a required field while it is on) without the
// four required fields (DB.md §5.12). The form checks this first; this is the backstop.
const REQUIRED_WHEN_ENABLED = "business_ai_settings_required_when_enabled";

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  // Cap what is echoed back to the form, so a forged oversized post isn't sent back in full.
  return typeof value === "string" ? value.slice(0, AI_FIELD_MAX_LENGTH * 2) : "";
};

export async function saveAiSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, business } = await requireBusiness();

  const values: Record<string, string> = {
    enabled: text(formData, "enabled") === "on" ? "on" : "off",
    replyDelayMinutes: text(formData, "replyDelayMinutes"),
    followUpCount: text(formData, "followUpCount"),
  };
  for (const field of TEXT_FIELDS) values[field] = text(formData, field);

  const parsed = aiSettingsSchema.safeParse({ ...values, enabled: values.enabled === "on" });
  if (!parsed.success) {
    return {
      ok: false,
      message: t.errors.fix,
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
      values,
    };
  }

  const s = parsed.data;
  const { data, error } = await supabase
    .from("business_ai_settings")
    .update({
      enabled: s.enabled,
      reply_delay_minutes: s.replyDelayMinutes,
      follow_up_count: s.followUpCount,
      about: s.about,
      services: s.services,
      prices: s.prices,
      working_hours: s.workingHours,
      location: s.location,
      contact: s.contact,
      faq: s.faq,
      extra_instructions: s.extraInstructions,
    })
    .eq("business_id", business.id)
    .select("business_id");

  if (error?.code === "23514" && error.message.includes(REQUIRED_WHEN_ENABLED)) {
    // Only reachable if the form was bypassed or the row changed in between: show the same
    // "fill in …" hint the switch shows, on the fields it names.
    const missing = missingRequiredFields(s);
    const named = missing.length ? missing : AI_REQUIRED_FIELDS;
    const fieldErrors: Record<string, string[]> = {};
    for (const field of named) fieldErrors[field] = [en.validation.aiFieldRequired];
    return {
      ok: false,
      message: t.missingHint(named.map((field) => t.fields[field].label)),
      fieldErrors,
      values,
    };
  }
  if (error || !data?.length) {
    console.error("[settings/ai] save failed", { businessId: business.id, code: error?.code ?? "no_row" });
    return { ok: false, message: t.errors.generic, values };
  }

  refresh();
  const saved: Record<string, string> = {
    enabled: s.enabled ? "on" : "off",
    replyDelayMinutes: String(s.replyDelayMinutes),
    followUpCount: String(s.followUpCount),
  };
  for (const field of TEXT_FIELDS) saved[field] = s[field];
  return { ok: true, message: t.saved, values: saved };
}
