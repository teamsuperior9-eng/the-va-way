import type { Metadata } from "next";
import LegalPage from "../LegalPage";
import { TERMS } from "../legal-data";

export const metadata: Metadata = { title: TERMS.title, description: "The terms for using CoBunk." };

export default function TermsPage() {
  return <LegalPage doc={TERMS} />;
}
