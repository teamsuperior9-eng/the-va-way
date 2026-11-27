import type { Metadata } from "next";
import "../globals.css";
import { AuthProvider } from "@/lib/cloud/auth";

export const metadata: Metadata = { title: "Partner portal" };

/** The partner portal: for caseworkers at agencies that refer residents. Separate from the team's app. */
export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
