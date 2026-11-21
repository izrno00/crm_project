import { RiChatSmile2Line, RiPriceTag3Line, RiShieldCheckLine, RiTranslate2 } from "@remixicon/react";
import { Container } from "@/components/landing/marketing-shell";
import { FeatureRow } from "@/components/landing/feature-row";
import { SectionHeading } from "@/components/landing/section-heading";
import { en } from "@/lib/strings/en";
import aiConversation from "@/public/landing/ai-conversation.png";
import automations from "@/public/landing/automations.png";

const t = en.landing.ai;

// What the AI will and won't do, straight from PRD AI-15 to AI-19.
const limits = [
  { text: t.limits.facts, icon: RiShieldCheckLine },
  { text: t.limits.prices, icon: RiPriceTag3Line },
  { text: t.limits.skips, icon: RiChatSmile2Line },
  { text: t.limits.language, icon: RiTranslate2 },
];

export function AiSection() {
  return (
    <section id="ai" aria-labelledby="ai-title" className="scroll-mt-16 border-y bg-muted/40 py-20 md:py-28">
      <Container>
        <SectionHeading id="ai-title" title={t.title} lead={t.lead} />

        <div className="mt-16 flex flex-col gap-20 md:mt-20 md:gap-28">
          <FeatureRow
            title={t.setup.title}
            body={t.setup.body}
            image={automations}
            imageAlt={t.setup.screenshotAlt}
          />
          <FeatureRow
            title={t.followUps.title}
            body={t.followUps.body}
            image={aiConversation}
            imageAlt={t.followUps.screenshotAlt}
            imageLeft
          />
        </div>

        <div className="mt-20 md:mt-28">
          <h3 className="text-center text-xl font-semibold tracking-tight">{t.limitsTitle}</h3>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {limits.map(({ text, icon: Icon }) => (
              <li
                key={text}
                className="reveal flex flex-col gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-foreground/15"
              >
                <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <p className="font-medium text-pretty">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
