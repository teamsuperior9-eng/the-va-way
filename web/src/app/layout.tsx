import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif, Playfair_Display } from "next/font/google";
import { MotionProvider } from "@/components/motion";
import { BRAND } from "@/content/site";
import { SITE_URL, pageMeta } from "@/content/seo";
import "./globals.css";

// Fortwell's type: Geist for everything, Geist Mono for receipts and numbers, Instrument Serif for italic accents,
// and Playfair Display bold for FORTWELL in the logo.
const serif = Instrument_Serif({ variable: "--font-instrument", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });
const logo = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], weight: "700" });
const body = Geist({ variable: "--font-geist", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${BRAND.name} · Furnished rooms in ${BRAND.area}`, template: `%s · ${BRAND.name}` },
  applicationName: BRAND.name,
  ...pageMeta({
    description: `Furnished private and shared rooms in managed houses in ${BRAND.area}. Weekly or monthly, utilities and Wi-Fi included. Caseworkers can refer online.`,
    path: "/",
  }),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${serif.variable} ${logo.variable} ${body.variable} ${mono.variable} antialiased`}>
      <body className="min-h-full flex flex-col">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
