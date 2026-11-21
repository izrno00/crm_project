import { en } from "@/lib/strings/en";

// Same-page sections of the landing page. Prefixed with "/" so they also work from /privacy and /terms.
export const navLinks = [
  { href: "/#product", label: en.landing.nav.product },
  { href: "/#features", label: en.landing.nav.features },
  { href: "/#pricing", label: en.landing.nav.pricing },
  { href: "/#faq", label: en.landing.nav.faq },
] as const;
