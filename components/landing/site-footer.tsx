import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/landing/marketing-shell";
import { en } from "@/lib/strings/en";

const t = en.landing.footer;

const linkClass =
  "rounded-sm text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30";

const productLinks = [
  { href: "/#features", label: t.links.features },
  { href: "/#ai", label: t.links.ai },
  { href: "/#pricing", label: t.links.pricing },
  { href: "/#faq", label: t.links.faq },
];

export function SiteFooter() {
  return (
    <footer className="border-t">
      <Container className="grid gap-10 py-12 sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <Logo className="text-lg font-semibold tracking-tight" />
          <p className="max-w-xs text-sm text-pretty text-muted-foreground">{t.tagline}</p>
        </div>
        <FooterColumn title={t.productTitle}>
          {productLinks.map((link) => (
            <li key={link.href}>
              <a href={link.href} className={linkClass}>
                {link.label}
              </a>
            </li>
          ))}
        </FooterColumn>
        <FooterColumn title={t.contactTitle}>
          <li>
            <a href={`mailto:${en.landing.contactEmail}`} className={linkClass}>
              {en.landing.contactEmail}
            </a>
          </li>
        </FooterColumn>
        <FooterColumn title={t.legalTitle}>
          <li>
            <Link href="/privacy" className={linkClass}>
              {en.legal.privacy.title}
            </Link>
          </li>
          <li>
            <Link href="/terms" className={linkClass}>
              {en.legal.terms.title}
            </Link>
          </li>
        </FooterColumn>
      </Container>
      <Container className="border-t py-6">
        <p className="text-sm text-muted-foreground">{t.copyright}</p>
      </Container>
    </footer>
  );
}

function FooterColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="flex flex-col gap-2">{children}</ul>
    </div>
  );
}
