import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/landing/marketing-shell";
import { Screenshot } from "@/components/landing/screenshot";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";
import dashboard from "@/public/landing/dashboard.png";

const t = en.landing;

// The entrance runs top to bottom, 300 ms apart: title, lead and buttons blur into focus, then the
// screenshot fades and rises without blur, shortly after the buttons start (.hero-in in
// app/globals.css; off under reduced motion).
export function Hero() {
  return (
    <section
      id="product"
      aria-labelledby="hero-title"
      className="relative isolate scroll-mt-16 pt-16 pb-20 md:pt-24 md:pb-28"
    >
      <div aria-hidden="true" className="hero-backdrop pointer-events-none absolute inset-0 -z-10" />
      <Container className="flex flex-col items-center text-center">
        <h1
          id="hero-title"
          className="hero-in max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl md:text-6xl"
        >
          {t.hero.title}
        </h1>
        <p className="hero-in mt-6 max-w-2xl text-lg text-pretty text-muted-foreground [--hero-delay:300ms]">
          {t.hero.lead}
        </p>
        <div className="hero-in mt-8 flex flex-col gap-3 [--hero-delay:600ms] sm:flex-row">
          <Link href="/login" className={cn(buttonVariants({ size: "lg" }))}>
            {t.actions.getStarted}
          </Link>
          {/* cn() resolves the variant's conflicting border classes, as <Button> does. */}
          <a href="#features" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            {t.actions.exploreProduct}
          </a>
        </div>
        <Screenshot
          src={dashboard}
          alt={t.hero.screenshotAlt}
          sizes="(min-width: 1392px) 1344px, calc(100vw - 2rem)"
          preload
          className="hero-in mt-14 w-full [--hero-blur:0px] [--hero-delay:750ms] [--hero-duration:1400ms] [--hero-rise:16px] md:mt-16"
        />
      </Container>
    </section>
  );
}
