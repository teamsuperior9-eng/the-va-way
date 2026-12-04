import type { Metadata } from "next";
import { DM_Sans, Manrope } from "next/font/google";
import { hostScript } from "@/lib/hosts";
import { sidebarScript } from "@/lib/sidebar-pref";
import "./documents.css";

const body = DM_Sans({ variable: "--font-body", subsets: ["latin"] });
const head = Manrope({ variable: "--font-head", subsets: ["latin"], weight: ["700", "800"] });

export const metadata: Metadata = {
  title: { default: "CoBunk", template: "%s · CoBunk" },
  description: "The CRM for rent-by-the-room operators. Find the house, light every window.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the sidebar script below may add data-sidebar to <html> before React hydrates.
    <html lang="en" className={`${body.variable} ${head.variable}`} suppressHydrationWarning>
      <head>
        {/* cobunk.com is the public site and app.cobunk.com the app; move to the right one before drawing. */}
        <script dangerouslySetInnerHTML={{ __html: hostScript() }} />
        {/* A folded sidebar stays folded from the first paint, with no flash of the wide one. */}
        <script dangerouslySetInnerHTML={{ __html: sidebarScript() }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
