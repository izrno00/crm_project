import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Container } from "@/components/landing/marketing-shell";
import { SectionHeading } from "@/components/landing/section-heading";
import { en } from "@/lib/strings/en";

const t = en.landing.faq;

// Answers are grounded in the PRD: INT-11, AI-7, PRIV-5 (PRD LAND-9).
export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 border-t py-20 md:py-28">
      <Container className="max-w-3xl">
        <SectionHeading id="faq-title" title={t.title} />
        <Accordion className="mt-12 rounded-xl bg-card">
          {t.items.map((item) => (
            <AccordionItem key={item.question} value={item.question}>
              <AccordionTrigger className="px-5 py-4 text-base">{item.question}</AccordionTrigger>
              <AccordionContent className="px-1 text-base text-pretty text-muted-foreground">
                {item.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </section>
  );
}
