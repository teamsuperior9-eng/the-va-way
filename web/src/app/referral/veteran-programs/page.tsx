import SpokePage, { spokeMetadata } from "@/components/seo/SpokePage";

// A search page: its words live in content/seo-pages.ts, its layout in components/seo/SpokePage.tsx.
const PATH = "/referral/veteran-programs";

export const metadata = spokeMetadata(PATH);

export default function ReferralVeteranProgramsPage() {
  return <SpokePage path={PATH} />;
}
