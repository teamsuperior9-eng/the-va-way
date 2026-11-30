import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { TERMS } from "@/content/legal";
import { pageMeta } from "@/content/seo";

export const metadata: Metadata = pageMeta({
  title: TERMS.title,
  description: "The terms for using the Fortwell Living website, contact form and referral form.",
  path: "/terms",
});

export default function TermsPage() {
  return <LegalPage doc={TERMS} />;
}
