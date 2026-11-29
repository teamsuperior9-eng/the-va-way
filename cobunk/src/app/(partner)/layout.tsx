import type { Metadata, Viewport } from "next";
import "../globals.css";
import "../(member)/member.css";
import "./partner.css";
import { AuthProvider } from "@/lib/cloud/auth";
import { PartnerProvider } from "@/lib/partner-app";
import { PartnerShell } from "@/components/partner/Shell";

export const metadata: Metadata = { title: "Partner portal" };
/** Phone-first: the page runs under the notch and home bar, and the frame pads for them. */
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f4f6f3" };

/** The partner portal: for caseworkers at agencies that refer residents. Separate from the team's app. */
export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <PartnerProvider>
        <PartnerShell>{children}</PartnerShell>
      </PartnerProvider>
    </AuthProvider>
  );
}
