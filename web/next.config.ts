import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Hosts `next dev` is reached by besides its own (a preview tunnel, a phone on the LAN). Without them
  // its dev resources are blocked and the page never hydrates. Comma-separated; see .env.example.
  allowedDevOrigins: (process.env.NEXT_DEV_ORIGINS ?? "").split(",").map((host) => host.trim()).filter(Boolean),
  cacheComponents: true,
  partialPrefetching: true,
  // The site is deployed as static files on Firebase Hosting, with no server to run the image
  // optimizer (/_next/image would 404). The photos are already sized and compressed .webp files.
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
