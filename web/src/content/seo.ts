import type { Metadata } from "next";
import { BRAND } from "@/content/site";

// Every page's search and share tags in one shape: title, description, canonical link, Open Graph and Twitter.
// Next replaces (doesn't merge) a parent's openGraph and twitter objects, so each page gets the full set from here.
// The share picture is app/opengraph-image.tsx, which Next adds to every page.

export const SITE_URL = `https://${BRAND.domain}`;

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
