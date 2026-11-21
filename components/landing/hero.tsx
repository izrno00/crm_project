import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/landing/marketing-shell";
import { Screenshot } from "@/components/landing/screenshot";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";
import dashboard from "@/public/landing/dashboard.png";

const t = en.landing;

export function Hero() {
  return (
    <section id="product" aria-labelledby="hero-title" className="scroll-mt-16 pt-16 pb-20 md:pt-24 md:pb-28">
      <Container className="flex flex-col items-center text-center">
        <h1
          id="hero-title"
          className="max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl md:text-6xl"
        >
          {t.hero.title}
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">{t.hero.lead}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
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
          sizes="(min-width: 1152px) 1104px, calc(100vw - 2rem)"
          preload
          className="mt-14 w-full md:mt-16"
        />
      </Container>
    </section>
  );
}
