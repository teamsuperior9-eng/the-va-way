import type { Metadata } from "next";
import "./apply.css";

export const metadata: Metadata = { title: { absolute: "Member Application" }, robots: { index: false, follow: false } };

/** The Member Application a company shares as a link (cobunk.com/apply/{orgId}). Uses the website form's styles. */
export default function ApplyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
