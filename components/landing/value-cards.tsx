import { RiInboxArchiveLine, RiListCheck3, RiReplyLine } from "@remixicon/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Container } from "@/components/landing/marketing-shell";
import { SectionHeading } from "@/components/landing/section-heading";
import { en } from "@/lib/strings/en";

const t = en.landing.value;

const cards = [
  { ...t.cards.capture, icon: RiInboxArchiveLine },
  { ...t.cards.organize, icon: RiListCheck3 },
  { ...t.cards.followUp, icon: RiReplyLine },
];

export function ValueCards() {
  return (
    <section aria-labelledby="value-title" className="border-y bg-muted/40 py-20 md:py-28">
      <Container>
        <SectionHeading id="value-title" title={t.title} />
        <ul className="mt-12 grid gap-4 md:grid-cols-3 md:gap-6">
          {cards.map(({ title, body, icon: Icon }) => (
            <li key={title} className="reveal">
              <Card className="h-full rounded-xl shadow-none ring-border transition-colors hover:ring-foreground/15">
                <CardHeader className="gap-4">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <CardTitle className="text-lg font-semibold">{title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-base text-pretty text-muted-foreground">{body}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
