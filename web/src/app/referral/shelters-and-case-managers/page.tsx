import SpokePage, { spokeMetadata } from "@/components/seo/SpokePage";

// A search page: its words live in content/seo-pages.ts, its layout in components/seo/SpokePage.tsx.
const PATH = "/referral/shelters-and-case-managers";

export const metadata = spokeMetadata(PATH);

export default function ReferralSheltersAndCaseManagersPage() {
  return <SpokePage path={PATH} />;
}
