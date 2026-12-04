// The member app's screens (docs/MEMBER_APP.md): a static copy of the member pages for Capacitor.
// Built by `npm run build:mobile` (scripts/build-mobile.mjs writes mobile/app/ first). Output: mobile/out.
import path from "node:path";
import type { NextConfig } from "next";

const root = path.resolve(__dirname, "..");

const nextConfig: NextConfig = {
  // Plain files the phone serves itself: no server, so no headers, redirects or image server.
  output: "export",
  images: { unoptimized: true },
  // The pages are the website's own, already checked by `npm run typecheck` in cobunk/.
  typescript: { ignoreBuildErrors: true },
  outputFileTracingRoot: root,
  turbopack: {
    // The real pages live in ../src, so Turbopack works from cobunk/.
    root,
    // The phone's features: the app gets the real Capacitor plugins; the website's file loads none.
    resolveAlias: { "@/lib/native-plugins": "../src/lib/native-plugins.app.ts" },
    rules: {
      "*.css": {
        // Tailwind looks for class names from cobunk/ (where the pages are), not from mobile/.
        loaders: [{ loader: "@tailwindcss/turbopack", options: { base: root } }],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
