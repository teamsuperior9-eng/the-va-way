import type { Metadata } from "next";
import "../globals.css";
import { AuthProvider } from "@/lib/cloud/auth";
import { MemberProvider } from "@/lib/member";
import { MemberShell } from "@/components/MemberShell";

export const metadata: Metadata = { title: "Member app" };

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
