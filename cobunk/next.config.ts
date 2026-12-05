import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A hosted preview serves the dev server from a different host each session, and Next blocks that
  // host's dev resources (hot reload and the hydration data) unless it is listed, which leaves pages
  // on their loading placeholder. Every hosted preview is one label under the domain, so a one-label
  // wildcard covers it; add any other hosts with ALLOWED_DEV_ORIGINS (comma-separated).
  // Development only: `next start` and a deploy ignore this setting.
  allowedDevOrigins: [
    "*.freebuff.site",
    ...(process.env.ALLOWED_DEV_ORIGINS?.split(",").map((h) => h.trim()).filter(Boolean) ?? []),
  ],
  // Only the website contact form (/form/{orgId}) may sit in an iframe on another site: companies
  // embed it on their own websites. Every other page can be framed only by CoBunk itself.
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }] },
      // Listed last, so it wins for the form's pages.
      { source: "/form/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }] },
    ];
  },
  // Pages that moved or were removed, so old links and bookmarks still land somewhere.
  async redirects() {
    return [
      { source: "/money/import", destination: "/settings/import", permanent: false },
      { source: "/money/ledger", destination: "/settings/import", permanent: false },
      { source: "/money/loans", destination: "/money", permanent: false },
      { source: "/money/funding", destination: "/money", permanent: false },
      // Automations & AI is one page in the menu now, not a tab in three stages.
      { source: "/leads/automations", destination: "/automations", permanent: false },
      { source: "/members/automations", destination: "/automations", permanent: false },
      { source: "/partners/automations", destination: "/automations", permanent: false },
    ];
  },
  turbopack: {
    // Keep Turbopack inside this app, even if other lockfiles sit higher up the disk.
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
