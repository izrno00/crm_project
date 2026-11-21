import type { Metadata } from "next";
import { Suspense } from "react";
import { AiSettingsForm } from "@/components/app/automations/ai-settings-form";
import { aiBusinessInfoFromRow } from "@/lib/ai/settings";
import { requireBusiness } from "@/lib/dal";
import { en } from "@/lib/strings/en";

export const metadata: Metadata = { title: "Automations" };

// The Automations page (PRD AI-1 to AI-7, Tech.md §18.2). The heading is part of the static
// shell; the AI replies settings read the session and stream in behind their own boundary.
export default function AutomationsPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <h1 className="font-heading text-3xl font-medium">{en.automations.title}</h1>
      <Suspense fallback={<div className="h-[60rem] animate-pulse rounded-4xl bg-muted" aria-hidden="true" />}>
        <AiSettingsContent />
      </Suspense>
    </div>
  );
}

async function AiSettingsContent() {
  const { supabase, business } = await requireBusiness();

  // Both reads use the owner's client, so RLS limits them to this business (DB.md §8).
  const [settings, pending] = await Promise.all([
    supabase
      .from("business_ai_settings")
      .select(
        "enabled, reply_delay_minutes, follow_up_count, about, services, prices, working_hours, location, contact, faq, extra_instructions",
      )
      .eq("business_id", business.id)
      .single(),
    // For "Turning this off cancels {n} scheduled AI messages" (PRD AI-7).
    supabase
      .from("ai_jobs")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .in("status", ["scheduled", "running"]),
  ]);
  // The row always exists (migration 13 and create_business_with_owner insert it, DB.md §5.12).
  if (settings.error) throw new Error(`Could not load AI settings (${settings.error.code})`);
  if (pending.error) throw new Error(`Could not count AI jobs (${pending.error.code})`);

  const row = settings.data;

  // The form renders the settings card and the "Try it" card, which reads the form's unsaved values.
  return (
    <AiSettingsForm
      defaults={{
        enabled: row.enabled,
        replyDelayMinutes: row.reply_delay_minutes,
        followUpCount: row.follow_up_count,
        ...aiBusinessInfoFromRow(row),
      }}
      pendingJobs={pending.count ?? 0}
    />
  );
}
