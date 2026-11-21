import { Container, MarketingShell } from "@/components/landing/marketing-shell";
import { en } from "@/lib/strings/en";

// Placeholder legal page (PRD LAND-11): replaced with the real text before launch.
export function LegalPage({ title, intro }: { title: string; intro: string }) {
  return (
    <MarketingShell>
      <Container className="max-w-3xl py-20 md:py-28">
        <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">{title}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{en.legal.lastUpdated}</p>
        <div className="mt-10 flex flex-col gap-4 text-lg text-pretty">
          <p>{intro}</p>
          <p className="text-muted-foreground">{en.legal.comingSoon}</p>
          <p className="text-muted-foreground">
            {en.legal.contact}{" "}
            <a
              href={`mailto:${en.landing.contactEmail}`}
              className="text-primary underline-offset-4 hover:underline"
            >
              {en.landing.contactEmail}
            </a>
            .
          </p>
        </div>
      </Container>
    </MarketingShell>
  );
}
