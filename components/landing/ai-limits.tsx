import Link from "next/link";
import { RiArrowRightLine } from "@remixicon/react";
import { buttonVariants } from "@/components/ui/button";
import { AiFlow } from "@/components/landing/ai-flow";
import {
  EstimatesMini,
  FactsMini,
  LanguageMini,
  LimitsBoundary,
  LimitsStreaks,
  StepBackMini,
} from "@/components/landing/limits-graphics";
import { Container } from "@/components/landing/marketing-shell";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.landing.ai;

const items = [
  { ...t.items.facts, Mini: FactsMini },
  { ...t.items.prices, Mini: EstimatesMini },
  { ...t.items.skips, Mini: StepBackMini },
  { ...t.items.language, Mini: LanguageMini },
];

// The dark AI section (docs/ui-rules.md): what the AI will and won't do (PRD AI-15 to AI-19), then how
// it handles an inquiry (PRD §5.13). Three parts inside the page frame:
// 1. a big headline that comes into focus while a glowing boundary draws itself around it on scroll,
// 2. four limits in columns split by thin lines, each with an isometric mini-drawing,
// 3. three auto-advancing steps beside a line diagram with travelling pulses.
export function AiLimits() {
  return (
    // z-10 + the --curtain timeline: this section slides up over the pinned Pricing section.
    <section
      aria-labelledby="ai-limits-title"
      data-header-tone="dark"
      className="landing-dark curtain-top relative z-10 bg-background text-foreground"
    >
      <Container>
        <div className="lg:border-x">
          <div className="limits-stage relative aspect-[360/440] md:aspect-[1000/440]">
            <div aria-hidden="true" className="limits-stripes absolute inset-0 overflow-hidden">
              <LimitsStreaks />
            </div>
            <LimitsBoundary />
            <div className="limits-headline absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
              <p className="text-sm text-muted-foreground md:text-base">{t.kicker}</p>
              <h2
                id="ai-limits-title"
                className="mt-3 max-w-[12ch] text-[2.5rem] leading-[1.05] font-medium tracking-tight text-balance md:max-w-none md:text-6xl lg:text-7xl"
              >
                {t.title}
              </h2>
            </div>
          </div>

          <ul className="grid border-t sm:grid-cols-2 lg:grid-cols-4">
            {items.map(({ title, body, Mini }) => (
              <li
                key={title}
                className="flex flex-col border-b py-10 last:border-b-0 sm:px-8 sm:odd:border-r sm:nth-[n+3]:border-b-0 lg:border-r lg:border-b-0 lg:last:border-r-0"
              >
                <Mini />
                <h3 className="mt-10 text-base font-medium">{title}</h3>
                <p className="mt-1 text-pretty text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>

          <div className="border-t">
            <AiFlow
              stepsLabel={t.flow.stepsLabel}
              steps={t.flow.steps}
              nodes={t.flow.nodes}
              intro={
                <>
                  <span className="inline-flex rounded-md bg-[color-mix(in_oklch,var(--glow-a)_14%,transparent)] px-2 py-0.5 text-sm font-medium text-[var(--glow-a)]">
                    {t.flow.badge}
                  </span>
                  <h3 className="mt-6 max-w-lg text-3xl leading-[1.15] font-medium tracking-tight text-pretty md:text-[2.5rem]">
                    {t.flow.titleLead} <span className="text-muted-foreground">{t.flow.titleRest}</span>
                  </h3>
                  <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-8")}>
                    {en.landing.actions.getStarted}
                    <RiArrowRightLine data-icon="inline-end" aria-hidden="true" />
                  </Link>
                </>
              }
            />
          </div>
        </div>
      </Container>
    </section>
  );
}
