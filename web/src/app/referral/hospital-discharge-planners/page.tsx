import SpokePage, { spokeMetadata } from "@/components/seo/SpokePage";

// A search page: its words live in content/seo-pages.ts, its layout in components/seo/SpokePage.tsx.
const PATH = "/referral/hospital-discharge-planners";

export const metadata = spokeMetadata(PATH);

export default function ReferralHospitalDischargePlannersPage() {
  return <SpokePage path={PATH} />;
}
