import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev only: let a tunnel or preview host load the dev assets and HMR socket. Next allows
  // localhost and the host it started with; anything else must be listed here. Set it per process,
  // e.g. NEXT_ALLOWED_DEV_ORIGINS=my-preview.example.com, so no hostname is baked into the repo.
  allowedDevOrigins: (process.env.NEXT_ALLOWED_DEV_ORIGINS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean),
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
