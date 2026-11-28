import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { TERMS } from "@/content/legal";

export const metadata: Metadata = { title: TERMS.title, description: "The terms for using the Fortwell Living website and contact form." };

export default function TermsPage() {
  return <LegalPage doc={TERMS} />;
}
