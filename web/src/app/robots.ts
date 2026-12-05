import type { MetadataRoute } from "next";
import { SITE_URL } from "@/content/seo";

// Every public page is open to every crawler, and the sitemap lists them all. The one exception is /logos, an
// internal page for choosing the logo: it isn't linked anywhere and is marked noindex.

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/logos" },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
