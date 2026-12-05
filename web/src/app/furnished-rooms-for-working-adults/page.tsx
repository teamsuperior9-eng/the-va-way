import SpokePage, { spokeMetadata } from "@/components/seo/SpokePage";

// A search page: its words live in content/seo-pages.ts, its layout in components/seo/SpokePage.tsx.
const PATH = "/furnished-rooms-for-working-adults";

export const metadata = spokeMetadata(PATH);

export default function FurnishedRoomsForWorkingAdultsPage() {
  return <SpokePage path={PATH} />;
}
