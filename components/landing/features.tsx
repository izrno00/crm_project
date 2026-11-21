import Image, { type StaticImageData } from "next/image";
import { Container } from "@/components/landing/marketing-shell";
import { FeatureNav } from "@/components/landing/feature-nav";
import { en } from "@/lib/strings/en";
import aiConversation from "@/public/landing/ai-conversation.png";
import automations from "@/public/landing/automations.png";
import conversation from "@/public/landing/conversation.png";
import inquiries from "@/public/landing/inquiries.png";

const t = en.landing.features;

type Feature = {
  id: string;
  image: StaticImageData;
  /** Where the visible crop starts, as % of the screenshot's width and height: the part that shows the feature. */
  focus: { x: number; y: number };
  copy: (typeof t.items)[keyof typeof t.items];
};

// `ai` stays the AI panel's id: the footer's "AI" link points at /#ai.
const features: Feature[] = [
  // The inquiry list, with the sidebar for context.
  { id: "inquiry-tracking", image: inquiries, focus: { x: 0, y: 0 }, copy: t.items.tracking },
  // The thread: subject, the customer's message and the reply.
  { id: "email-replies", image: conversation, focus: { x: 19, y: 9 }, copy: t.items.email },
  // The AI replies card: switch, reply delay and follow-ups.
  { id: "ai", image: automations, focus: { x: 36, y: 8 }, copy: t.items.aiReplies },
  // The violet AI reply and the "AI follow-up scheduled · Cancel" line under it.
  { id: "follow-ups", image: aiConversation, focus: { x: 19, y: 33 }, copy: t.items.followUps },
];

// Features and AI in one framed section (docs/ui-rules.md): a badge and two-tone heading, then on
// large screens a sticky list on the left that follows the feature panels scrolling on the right.
// Each panel has a two-tone sentence above a dotted canvas where its screenshot bleeds off the edges.
export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-16">
      <Container>
        <div className="lg:border-x">
          <header className="border-b py-16 md:py-20 lg:px-14">
            <span className="inline-flex rounded-md bg-primary/10 px-2 py-0.5 text-sm font-medium text-primary">
              {t.badge}
            </span>
            <h2
              id="features-title"
              className="mt-6 max-w-3xl text-3xl leading-[1.15] font-medium tracking-tight text-pretty md:text-[2.5rem]"
            >
              <span className="block">{t.titleLead}</span>
              <span className="text-muted-foreground">{t.titleRest}</span>
            </h2>
          </header>

          <div className="lg:grid lg:grid-cols-[1fr_3fr]">
            <div className="hidden border-r lg:block">
              <div className="sticky top-16 py-20">
                <FeatureNav label={t.listLabel} items={features.map(({ id, copy }) => ({ id, label: copy.label }))} />
              </div>
            </div>

            <div>
              {features.map(({ id, image, focus, copy }) => (
                <article
                  key={id}
                  id={id}
                  aria-labelledby={`${id}-title`}
                  className="flex scroll-mt-16 flex-col border-b last:border-b-0 lg:min-h-[80svh]"
                >
                  <div className="border-b py-12 lg:px-14 lg:py-20">
                    <h3
                      id={`${id}-title`}
                      className="max-w-md text-xl leading-snug font-medium tracking-tight text-pretty md:text-2xl"
                    >
                      {copy.lead} <span className="text-muted-foreground">{copy.rest}</span>
                    </h3>
                  </div>
                  <div className="feature-canvas relative h-80 overflow-hidden sm:h-[26rem] lg:h-auto lg:min-h-[26rem] lg:flex-1">
                    {/* A window anchored top-left that runs past the right and bottom edges. The screen
                        inside is shifted so its crop starts at the feature's focus point. */}
                    <div className="absolute top-8 -right-4 -bottom-4 left-6 rounded-xl border bg-card p-1.5 shadow-xl shadow-foreground/5 sm:top-10 sm:left-10 lg:top-14 lg:left-14">
                      <div className="h-full overflow-hidden rounded-lg border border-border/60">
                        <Image
                          src={image}
                          alt={copy.screenshotAlt}
                          sizes="(min-width: 1024px) 1088px, 640px"
                          placeholder="blur"
                          className="block h-auto w-[40rem] max-w-none lg:w-[68rem]"
                          style={{ transform: `translate(-${focus.x}%, -${focus.y}%)` }}
                        />
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
