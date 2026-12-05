import type { MetadataRoute } from "next";
import { PRIVACY, TERMS } from "@/content/legal";
import { SITE_URL } from "@/content/seo";
import { SPOKE_PATHS, SPOKES, type SpokePath } from "@/content/seo-pages";

// Every public page. The search pages come from content/seo-pages.ts, so adding one there lists it here too.
// Dates are fixed strings (no "now"), so the file builds the same every time and stays static.
// /logos is an internal page (noindex) and is left out on purpose.

/** When the home page and the two hub pages last changed. Move it forward when they do. */
const HUBS_UPDATED = "2026-12-05";

/** "November 28, 2026" → "2026-11-28". */
function isoDay(human: string) {
  const d = new Date(`${human} 12:00 UTC`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

/** How often each search page changes and how it ranks within the site. */
function spokeEntry(path: SpokePath): MetadataRoute.Sitemap[number] {
  const page = SPOKES[path];
  // /rooms carries the live room list; the city pages are the main local landing pages.
  const rank =
    path === "/rooms"
      ? { changeFrequency: "daily" as const, priority: 0.9 }
      : page.parent === "/rooms"
        ? { changeFrequency: "weekly" as const, priority: 0.8 }
        : { changeFrequency: "monthly" as const, priority: 0.7 };
  return { url: `${SITE_URL}${path}`, lastModified: page.updated, ...rank };
}

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, lastModified: HUBS_UPDATED, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/residents`, lastModified: HUBS_UPDATED, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/referral`, lastModified: HUBS_UPDATED, changeFrequency: "monthly", priority: 0.9 },
    ...SPOKE_PATHS.map(spokeEntry),
    { url: `${SITE_URL}/privacy`, lastModified: isoDay(PRIVACY.updated), changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, lastModified: isoDay(TERMS.updated), changeFrequency: "yearly", priority: 0.2 },
  ];
}
