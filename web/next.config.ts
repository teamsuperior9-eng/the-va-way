import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// The two settings that connect the site to CoBunk: the contact form's page and the webForm function.
// Without them the site still builds, but it serves the sample rooms and the referral page falls back to
// text/call — fine for a preview, not for fortwellliving.com. requireCoBunkSettings stops that deploy.
const COBUNK_VARS = ["NEXT_PUBLIC_CONTACT_FORM_URL", "NEXT_PUBLIC_REFERRAL_ENDPOINT"] as const;

function requireCoBunkSettings() {
  // WEB_SAMPLE_BUILD=1 says out loud that this build may run on sample rooms (CI, a preview channel).
  if (process.env.WEB_SAMPLE_BUILD === "1") return;
  const missing = COBUNK_VARS.filter((name) => !process.env[name]?.trim());
  if (!missing.length) return;
  throw new Error(
    [
      "Fortwell build stopped: no CoBunk settings, so the site would show sample rooms and no referral form.",
      `Missing: ${missing.join(", ")}`,
      "Put both values in web/.env.local (untracked; see .env.example) before `firebase deploy --only hosting`.",
      "For a build that really should run on sample data, set WEB_SAMPLE_BUILD=1.",
    ].join("\n"),
  );
}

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

/** Next loads .env.local (and .env.production) before this runs, so the values are visible here. */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) requireCoBunkSettings();
  return nextConfig;
}
