import Link from "next/link";
import { RiArrowRightLine } from "@remixicon/react";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/landing/marketing-shell";
import { RevealOnce } from "@/components/landing/reveal-once";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.landing.footer;

const productLinks = [
  { href: "/#features", label: t.links.features },
  { href: "/#ai", label: t.links.ai },
  { href: "/#pricing", label: t.links.pricing },
  { href: "/#faq", label: t.links.faq },
];

const focusRing = "rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/30";

// The public pages' footer (PRD LAND-10, docs/ui-rules.md): dark, like the AI section. Tagline and
// "Get started" on the left, Product and Contact columns, then a wordmark that spans the whole
// container width, then a bottom bar with the copyright and the legal links. The header stays light
// over it (no data-header-tone).
export function SiteFooter() {
  return (
    <footer className="landing-dark relative bg-background text-foreground">
      <Container>
        <div className="grid gap-12 pt-16 md:grid-cols-[2fr_1fr_1fr] md:pt-24">
          <div className="flex flex-col items-start gap-6">
            <p className="max-w-sm text-lg text-pretty text-muted-foreground">{t.tagline}</p>
            <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
              {en.landing.actions.getStarted}
              <RiArrowRightLine data-icon="inline-end" aria-hidden="true" />
            </Link>
          </div>

          <FooterColumn title={t.productTitle}>
            <ul className="flex flex-col gap-4">
              {productLinks.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className={cn(
                      focusRing,
                      "text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase transition-colors hover:text-foreground",
                    )}
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </FooterColumn>

          <FooterColumn title={t.contactTitle}>
            <p className="text-sm text-muted-foreground">{t.emailLabel}</p>
            <a
              href={`mailto:${en.landing.contactEmail}`}
              className={cn(focusRing, "mt-1 text-base text-foreground transition-colors hover:text-[var(--glow-a)]")}
            >
              {en.landing.contactEmail}
            </a>
          </FooterColumn>
        </div>

        {/* The wordmark: exactly the container's content width at every size (font-size in cqw). The
            mark comes into focus first, then the word. Screen readers hear "Flowdesk" once, from the logo. */}
        <RevealOnce className="@container mt-16 md:mt-24">
          <div className="footer-wordmark flex items-center leading-none font-semibold tracking-[-0.045em] whitespace-nowrap">
            <span className="reveal-once-item">
              <Logo showWordmark={false} className="footer-wordmark-mark" />
            </span>
            <span aria-hidden="true" className="reveal-once-item ml-[0.03em] [--reveal-delay:250ms]">
              <span className="text-foreground">Flow</span>
              <span className="text-muted-foreground">desk</span>
            </span>
          </div>
        </RevealOnce>

        <div className="mt-10 flex flex-col gap-4 border-t py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between md:mt-14">
          <p>{t.copyright}</p>
          <p className="flex items-center gap-2">
            <Link href="/privacy" className={cn(focusRing, "transition-colors hover:text-foreground")}>
              {en.legal.privacy.title}
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/terms" className={cn(focusRing, "transition-colors hover:text-foreground")}>
              {en.legal.terms.title}
            </Link>
          </p>
        </div>
      </Container>
    </footer>
  );
}

function FooterColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start">
      <h2 className="mb-6 text-xs font-semibold tracking-[0.12em] text-[var(--glow-a)] uppercase">{title}</h2>
      {children}
    </div>
  );
}
