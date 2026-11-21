import Link from "next/link";
import { RiCheckLine } from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Container } from "@/components/landing/marketing-shell";
import { SectionHeading } from "@/components/landing/section-heading";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.landing.pricing;

// Display only: no checkout, billing or plan enforcement (PRD LAND-8).
const plans = [
  { ...t.plans.starter, period: t.perMonth, highlight: false, badge: null },
  { ...t.plans.pro, period: t.perMonth, highlight: true, badge: t.popular },
  { ...t.plans.proYearly, period: t.perYear, highlight: false, badge: t.yearlyBadge },
];

export function Pricing() {
  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-16 py-20 md:py-28">
      <Container>
        <SectionHeading id="pricing-title" title={t.title} lead={t.lead} />
        <ul className="mx-auto mt-12 grid max-w-5xl gap-6 lg:grid-cols-3">
          {plans.map((plan) => (
            <li key={plan.name} className="reveal">
              <Card
                className={cn(
                  "h-full rounded-xl shadow-none transition-colors",
                  plan.highlight ? "ring-2 ring-primary" : "ring-border hover:ring-foreground/15",
                )}
              >
                <CardHeader className="gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle className="text-lg font-semibold">{plan.name}</CardTitle>
                    {plan.badge ? (
                      <Badge variant={plan.highlight ? "default" : "secondary"}>{plan.badge}</Badge>
                    ) : null}
                  </div>
                  <p className="flex items-baseline gap-1.5">
                    <span className="text-4xl font-semibold tracking-tight">{plan.price}</span>
                    <span className="text-muted-foreground">{plan.period}</span>
                  </p>
                  <CardDescription className="text-base">{plan.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex-1">
                  <ul className="flex flex-col gap-3">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex gap-3">
                        <RiCheckLine className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                        <span className="text-pretty">{feature}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter>
                  <Link
                    href="/login"
                    className={cn(
                      buttonVariants({ variant: plan.highlight ? "default" : "outline", size: "lg" }),
                      "w-full",
                    )}
                  >
                    {en.landing.actions.getStarted}
                  </Link>
                </CardFooter>
              </Card>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-center text-sm text-pretty text-muted-foreground">{t.footnote}</p>
      </Container>
    </section>
  );
}
