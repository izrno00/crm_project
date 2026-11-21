import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/legal-page";
import { en } from "@/lib/strings/en";

export const metadata: Metadata = {
  title: en.legal.privacy.title,
  description: en.legal.privacy.description,
};

export default function PrivacyPage() {
  return <LegalPage title={en.legal.privacy.title} intro={en.legal.privacy.intro} />;
}
