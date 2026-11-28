import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { PRIVACY } from "@/content/legal";

export const metadata: Metadata = { title: PRIVACY.title, description: "What Fortwell Living collects, why, and the choices you have." };

export default function PrivacyPage() {
  return <LegalPage doc={PRIVACY} />;
}
