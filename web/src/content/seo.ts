import type { Metadata } from "next";
import { BRAND } from "@/content/site";

// Every page's search and share tags in one shape: title, description, canonical link, Open Graph and Twitter.
// Next replaces (doesn't merge) a parent's openGraph and twitter objects, so each page gets the full set from here.
// The share picture is app/opengraph-image.tsx, which Next adds to every page.

export const SITE_URL = `https://${BRAND.domain}`;

/** Structured data for search engines: who we are and how to reach us. No street address (houses stay private). */
export const BUSINESS_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  name: BRAND.name,
  legalName: BRAND.legalName,
  url: SITE_URL,
  logo: `${SITE_URL}/icon.svg`,
  image: `${SITE_URL}/opengraph-image`,
  telephone: BRAND.phoneE164,
  email: BRAND.email,
  description: `Furnished private and shared rooms in managed houses in ${BRAND.area}. Weekly or monthly rent with utilities and Wi-Fi included.`,
  areaServed: [
    { "@type": "City", name: "Rock Hill, SC" },
    { "@type": "City", name: "Charlotte, NC" },
  ],
  contactPoint: [{ "@type": "ContactPoint", telephone: BRAND.phoneE164, email: BRAND.email, contactType: "customer service", areaServed: "US", availableLanguage: "English" }],
};

/** app/opengraph-image.tsx's address. The home page gets it on its own; other pages name it, since their own
 *  openGraph replaces the parent's. */
const IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: `${BRAND.name}: furnished rooms in ${BRAND.area}` };

export function pageMeta({ title, description, path }: { title?: string; description: string; path: string }): Metadata {
  const full = title ? `${title} · ${BRAND.name}` : `${BRAND.name} · Furnished rooms in ${BRAND.area}`;
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: BRAND.name,
      url: path,
      title: full,
      description,
      images: [IMAGE],
    },
    twitter: { card: "summary_large_image", title: full, description, images: [IMAGE] },
  };
}
