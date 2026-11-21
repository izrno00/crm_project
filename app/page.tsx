import type { Metadata } from "next";
import { AiLimits } from "@/components/landing/ai-limits";
import { Faq } from "@/components/landing/faq";
import { Features } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";
import { MarketingShell } from "@/components/landing/marketing-shell";
import { Pricing } from "@/components/landing/pricing";
import { ValueCards } from "@/components/landing/value-cards";
import { en } from "@/lib/strings/en";

export const metadata: Metadata = {
  title: { absolute: en.landing.meta.title },
  description: en.landing.meta.description,
};

// The public landing page (PRD §5.14, Tech.md §19). Static apart from the header's session check.
export default function Home() {
  return (
    <MarketingShell>
      <Hero />
      <ValueCards />
      <Features />
      {/* Shares the dark section's --curtain timeline with the pinned Pricing heading. */}
      <div className="curtain-scope">
        <AiLimits />
        <Pricing />
      </div>
      <Faq />
    </MarketingShell>
  );
}
