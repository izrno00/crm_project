import { Container } from "@/components/landing/marketing-shell";
import { ValueColumnMotion } from "@/components/landing/value-column-motion";
import { CaptureGraphic, FollowUpGraphic, OrganizeGraphic } from "@/components/landing/value-graphics";
import { en } from "@/lib/strings/en";

const t = en.landing.value;

const columns = [
  { ...t.cards.capture, Graphic: CaptureGraphic },
  { ...t.cards.organize, Graphic: OrganizeGraphic },
  { ...t.cards.followUp, Graphic: FollowUpGraphic },
];

// The value section: a left-aligned two-tone heading, then three columns split by thin lines, each
// with a numbered isometric drawing that tilts toward the cursor (docs/ui-rules.md).
export function ValueCards() {
  return (
    <section aria-labelledby="value-title" className="border-y bg-muted/40 py-20 md:py-28">
      <Container>
        <h2
          id="value-title"
          className="text-3xl leading-[1.1] font-medium tracking-tight text-pretty md:text-5xl"
        >
          {t.titleLead} <span className="text-muted-foreground">{t.titleRest}</span>
        </h2>
        <ul className="mt-14 grid divide-y md:mt-20 md:grid-cols-3 md:divide-x md:divide-y-0">
          {columns.map(({ title, body, Graphic }, i) => (
            <li key={title} className="reveal py-10 first:pt-0 last:pb-0 md:px-8 md:py-0 md:first:pl-0 md:last:pr-0">
              <ValueColumnMotion className="flex h-full flex-col">
                <span className="font-mono text-xs tracking-widest text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="mt-6 flex h-60 items-center justify-center">
                  <Graphic />
                </div>
                <h3 className="mt-8 text-base font-semibold">{title}</h3>
                <p className="mt-2 text-base text-pretty text-muted-foreground">{body}</p>
              </ValueColumnMotion>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
