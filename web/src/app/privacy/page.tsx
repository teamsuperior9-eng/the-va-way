import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { PRIVACY } from "@/content/legal";
import { pageMeta } from "@/content/seo";

export const metadata: Metadata = pageMeta({
  title: PRIVACY.title,
  description: "What Fortwell Living collects, why, and the choices you have.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return <LegalPage doc={PRIVACY} />;
}
