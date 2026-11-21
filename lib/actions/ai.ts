"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { AI_REFUSED, AiGenerationError, describeAiError } from "@/lib/ai/errors";
import { generateAiMessage } from "@/lib/ai/generate";
import {
  AI_FIELD_MAX_LENGTH,
  AI_OPTIONAL_FIELDS,
  AI_REQUIRED_FIELDS,
  missingRequiredFields,
  type AiRequiredField,
} from "@/lib/ai/settings";
import { requireBusiness } from "@/lib/dal";
import { aiPreviewSchema, aiSettingsSchema, idSchema } from "@/lib/validation";
import { en } from "@/lib/strings/en";
import type { ActionResult, ActionState } from "@/lib/actions/types";
import { createAdminClient } from "@/utils/supabase/admin";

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

export type AiPreviewResult =
  | { ok: true; kind: "reply"; body: string }
  | { ok: true; kind: "skip"; reason: string }
  | { ok: false; error: string };

const PREVIEW_WINDOW_SECONDS = 3600;

/** Previews per business per hour (Tech.md §13.2). Default 20. */
function previewLimit(): number {
  const value = Number(process.env.AI_PREVIEW_LIMIT);
  return Number.isInteger(value) && value > 0 ? value : 20;
}

/**
 * "Try it" (PRD AI-6, Tech.md §18.2): the reply the AI would write to a sample inquiry, with the
 * business information currently in the form, saved or not. It calls the same
 * `generateAiMessage()` as the runner. Nothing is stored or sent, and the logs carry ids and
 * codes only.
 */
export async function previewAiReply(input: unknown): Promise<AiPreviewResult> {
  const { business } = await requireBusiness();
  const p = t.preview;

  const parsed = aiPreviewSchema.safeParse(input);
  if (!parsed.success) {
    // The required fields are named together, like the switch's hint; otherwise the first problem.
    const missing = parsed.error.issues
      .filter((issue) => issue.path[0] === "settings" && issue.message === en.validation.aiFieldRequired)
      .map((issue) => issue.path[1] as AiRequiredField);
    if (missing.length) return { ok: false, error: p.missingHint(missing.map((field) => t.fields[field].label)) };
    return { ok: false, error: parsed.error.issues[0]?.message ?? t.errors.generic };
  }
  const { settings, sample } = parsed.data;

  // check_rate_limit is callable only with the service role (DB.md §7).
  const { data: allowed, error: limitError } = await createAdminClient().rpc("check_rate_limit", {
    p_key: `ai-preview:${business.id}`,
    p_max: previewLimit(),
    p_window_seconds: PREVIEW_WINDOW_SECONDS,
  });
  if (limitError) {
    console.error("[settings/ai] preview rate limit failed", { businessId: business.id, code: limitError.code });
    return { ok: false, error: t.errors.generic };
  }
  if (allowed === false) {
    console.info("[settings/ai] preview limited", { businessId: business.id });
    return { ok: false, error: p.limit };
  }

  const now = new Date();
  try {
    const outcome = await generateAiMessage({
      businessName: business.name,
      timeZone: business.timezone,
      info: settings,
      task: { kind: "reply" },
      inquiry: { customerName: sample.customerName, subject: sample.subject, message: sample.message, receivedAt: now },
      sentMessages: [],
      now,
      logIds: { businessId: business.id },
    });
    console.info("[settings/ai] preview", { businessId: business.id, outcome: outcome.kind });
    switch (outcome.kind) {
      case "reply":
        return { ok: true, kind: "reply", body: outcome.body };
      case "skip":
        return { ok: true, kind: "skip", reason: outcome.reason };
      case "refused":
        return { ok: false, error: describeAiError(AI_REFUSED) };
    }
  } catch (error) {
    const code = error instanceof AiGenerationError ? error.code : "unexpected";
    console.error("[settings/ai] preview failed", { businessId: business.id, code });
    return { ok: false, error: describeAiError(error instanceof AiGenerationError ? error.message : null) };
  }
}

/**
 * The Cancel button on a scheduled AI message (PRD DET-4g, AI-11; Tech.md §11.4). The
 * `cancel_ai_job` RPC checks the membership itself and only cancels a job that is still `scheduled`
 * or `running`; it returns false for anything else (already sent, being sent, cancelled, or another
 * business's job). The client shows the success toast, because it knows which message it was.
 */
export async function cancelAiJob(jobId: string): Promise<ActionResult> {
  const timeline = en.inquiries.detail.timeline.ai;
  const generic = en.inquiries.detail.errors.generic;
  if (!idSchema.safeParse(jobId).success) return { ok: false, error: generic };
  const { supabase, business } = await requireBusiness();

  const { data, error } = await supabase.rpc("cancel_ai_job", { p_job_id: jobId });
  // Refreshed either way: the row is replaced by the cancelled chip, or by whatever happened instead.
  refresh();
  if (error) {
    console.error("[ai] cancel failed", { businessId: business.id, jobId, code: error.code });
    return { ok: false, error: generic };
  }
  if (!data) return { ok: false, error: timeline.alreadyDone };
  console.info("[ai] job cancelled by owner", { businessId: business.id, jobId });
  return { ok: true };
}
