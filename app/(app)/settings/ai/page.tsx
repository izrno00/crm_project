import type { Metadata } from "next";
import { Suspense } from "react";
import { AiSettingsForm } from "@/components/settings/ai-settings-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { aiBusinessInfoFromRow } from "@/lib/ai/settings";
import { requireBusiness } from "@/lib/dal";
import { en } from "@/lib/strings/en";

export const metadata: Metadata = { title: "AI replies settings" };

const t = en.settings.ai;

// The AI replies settings tab (PRD AI-1 to AI-7, Tech.md §11.5 and §18.2).
export default function AiSettingsPage() {
  return (
    <Suspense fallback={<div className="h-[60rem] animate-pulse rounded-4xl bg-muted" aria-hidden="true" />}>
      <AiSettingsContent />
    </Suspense>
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.cardTitle}</CardTitle>
        <CardDescription>{t.cardDescription}</CardDescription>
      </CardHeader>
      <CardContent>
        <AiSettingsForm
          defaults={{
            enabled: row.enabled,
            replyDelayMinutes: row.reply_delay_minutes,
            followUpCount: row.follow_up_count,
            ...aiBusinessInfoFromRow(row),
          }}
          pendingJobs={pending.count ?? 0}
        />
      </CardContent>
    </Card>
  );
}
