import { Container } from "@/components/landing/marketing-shell";
import { FeatureRow } from "@/components/landing/feature-row";
import { en } from "@/lib/strings/en";
import conversation from "@/public/landing/conversation.png";
import inquiries from "@/public/landing/inquiries.png";

const t = en.landing.features;

export function Features() {
  return (
    <section id="features" aria-label={en.landing.nav.features} className="scroll-mt-16 py-20 md:py-28">
      <Container className="flex flex-col gap-20 md:gap-28">
        <FeatureRow
          title={t.tracking.title}
          body={t.tracking.body}
          points={t.tracking.points}
          image={inquiries}
          imageAlt={t.tracking.screenshotAlt}
        />
        <FeatureRow
          title={t.conversations.title}
          body={t.conversations.body}
          points={t.conversations.points}
          image={conversation}
          imageAlt={t.conversations.screenshotAlt}
          imageLeft
        />
      </Container>
    </section>
  );
}
