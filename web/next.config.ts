import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Dev only: allow a tunnel or preview host to load the dev assets and HMR socket (as in cobunk/).
  // Next allows localhost and the host it started with; set this per process, never bake a host in.
  allowedDevOrigins: (process.env.NEXT_ALLOWED_DEV_ORIGINS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean),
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
