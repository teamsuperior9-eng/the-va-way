import type { Metadata, Viewport } from "next";
import "../globals.css";
import "./member.css";
import { AuthProvider } from "@/lib/cloud/auth";
import { MemberProvider } from "@/lib/member";
import { MemberShell } from "@/components/MemberShell";

export const metadata: Metadata = { title: "Member app" };
/** Phone-first: the page runs under the notch and home bar, and the frame pads for them. */
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f4f6f3" };

/** The member app: for the people renting the rooms. Separate from the team's app. */
export default function MemberLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <MemberProvider>
        <MemberShell>{children}</MemberShell>
      </MemberProvider>
    </AuthProvider>
  );
}
