"use client";

import { useState } from "react";
import { RiMenuLine } from "@remixicon/react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { marketingScope } from "@/components/landing/marketing-theme";
import { navLinks } from "@/components/landing/nav-links";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.landing.nav;

// The section links on small screens. The sheet portals out of the marketing wrapper,
// so it carries the same Geist + light scope itself.
export function MobileNav() {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" className="md:hidden" aria-label={t.openMenu} />}
      >
        <RiMenuLine />
      </SheetTrigger>
      <SheetContent
        side="right"
        data-force-light={marketingScope["data-force-light"]}
        className={cn(marketingScope.className, "bg-background")}
      >
        <SheetHeader>
          <SheetTitle>
            <Logo className="text-lg font-semibold tracking-tight" />
            <span className="sr-only">{t.menuTitle}</span>
          </SheetTitle>
        </SheetHeader>
        <nav aria-label={t.label} className="px-4">
          <ul className="flex flex-col gap-1">
            {navLinks.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-lg px-3 py-2.5 text-base font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
