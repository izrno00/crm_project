import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/legal-page";
import { en } from "@/lib/strings/en";

export const metadata: Metadata = {
  title: en.legal.terms.title,
  description: en.legal.terms.description,
};

export default function TermsPage() {
  return <LegalPage title={en.legal.terms.title} intro={en.legal.terms.intro} />;
}
