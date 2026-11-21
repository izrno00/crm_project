import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { GuestActions, HeaderActions } from "@/components/landing/header-actions";
import { Container } from "@/components/landing/marketing-shell";
import { MobileNav } from "@/components/landing/mobile-nav";
import { navLinks } from "@/components/landing/nav-links";
import { en } from "@/lib/strings/en";

const t = en.landing.nav;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/70">
      <Container className="flex h-16 items-center gap-6">
        <Link href="/" aria-label={t.home} className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/30">
          <Logo className="text-xl font-semibold tracking-tight" />
        </Link>
        <nav aria-label={t.label} className="hidden md:block">
          <ul className="flex items-center gap-1">
            {navLinks.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {/* The only request-time part of the public pages: the signed-in check (Tech.md §19.2).
              The static shell shows the signed-out buttons until it resolves. */}
          <Suspense fallback={<GuestActions />}>
            <HeaderActions />
          </Suspense>
          <MobileNav />
        </div>
      </Container>
    </header>
  );
}
