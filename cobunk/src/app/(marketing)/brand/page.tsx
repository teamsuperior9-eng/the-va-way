import type { Metadata } from "next";
import BrandOptions from "./BrandOptions";

export const metadata: Metadata = {
  title: "Logo and sky options",
  robots: { index: false, follow: false },
};

export default function BrandPage() {
  return <BrandOptions />;
}
