import type { Metadata } from "next";
import LegalPage from "../LegalPage";
import { PRIVACY } from "../legal-data";

export const metadata: Metadata = { title: PRIVACY.title, description: "What CoBunk collects, how it's used, and who it's shared with." };

export default function PrivacyPage() {
  return <LegalPage doc={PRIVACY} />;
}
