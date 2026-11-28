import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only the website contact form (/form/{orgId}) may sit in an iframe on another site: companies
  // embed it on their own websites. Every other page can be framed only by CoBunk itself.
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }] },
      // Listed last, so it wins for the form's pages.
      { source: "/form/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }] },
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
