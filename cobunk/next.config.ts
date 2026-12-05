import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// The Firebase web values that Next bakes into the app at build time (src/lib/cloud/firebase.ts).
// Without them the app has no accounts and starts on the sample company kept in the browser, so a
// hosting build would silently publish a site that pretends to be a real one. requireFirebaseWebConfig
// stops that build instead of shipping it.
const FIREBASE_WEB_VARS = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
] as const;

/** A production build needs every Firebase web value, unless it is meant to run on the sample company. */
function requireFirebaseWebConfig() {
  // NEXT_PUBLIC_FIREBASE_EMULATOR=1 builds against the local emulators, which need no project.
  // COBUNK_SAMPLE_BUILD=1 says out loud that this build is allowed to serve the sample company
  // (the CI compile check, a local demo); it is not set for a hosting deploy.
  if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1" || process.env.COBUNK_SAMPLE_BUILD === "1") return;
  const missing = FIREBASE_WEB_VARS.filter((name) => !process.env[name]?.trim());
  if (!missing.length) return;
  throw new Error(
    [
      `CoBunk build stopped: no Firebase web values, so the site would serve the sample company with no sign-in.`,
      `Missing: ${missing.join(", ")}`,
      `Put all six NEXT_PUBLIC_FIREBASE_* values in .env.production (untracked) before \`firebase deploy --only hosting\`. Find them in the Firebase console under Project settings → Your apps, or with \`firebase apps:sdkconfig web <appId>\`.`,
      `For a build that really should use the sample company, set COBUNK_SAMPLE_BUILD=1.`,
    ].join("\n"),
  );
}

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

/** Next loads .env.production (and .env.local) before this runs, so the values are visible here. */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) requireFirebaseWebConfig();
  return nextConfig;
}
