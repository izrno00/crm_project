import type { Metadata } from "next";
import { AiSection } from "@/components/landing/ai-section";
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
      <AiSection />
      <Pricing />
      <Faq />
    </MarketingShell>
  );
}
